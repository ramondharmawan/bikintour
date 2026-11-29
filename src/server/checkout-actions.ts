"use server"

import { redirect } from "next/navigation"
import { appBaseUrl } from "@/lib/app-url"
import { createPaypalOrder, paypalConfigured } from "@/lib/paypal"
import { createAdminClient } from "@/lib/supabase/admin"
import { enforceRateLimit, go, message, requireCsrf, requirePlatformAdmin, requireSignedIn, safeUuid } from "@/server/helpers"

const PROOF_LIMIT = 4 * 1024 * 1024

function text(form: FormData, key: string, max: number) {
  return String(form.get(key) || "").trim().slice(0, max)
}

function targetPage(kind: string, id: string) {
  return kind === "booking" ? `/akun/pesanan/${id}` : `/akun/order/${id}`
}

/** Pesanan paket tour, tour AI, atau produk shop jual langsung. */
export async function createOrder(form: FormData) {
  const kind = text(form, "kind", 20)
  const ref = safeUuid(form.get("ref"))
  const back = text(form, "back", 200).startsWith("/") ? text(form, "back", 200) : "/"
  await requireCsrf(form, back)
  const { supabase, user } = await requireSignedIn(back)
  if (!["tour_package", "ai_tour", "shop"].includes(kind) || !ref) go(back, "Pesanan tidak valid.")
  const limit = await enforceRateLimit(supabase, `order:user:${user.id}`, 10, 3600)
  if (!limit.ok) go(back, limit.error)
  const travelDate = text(form, "travel_date", 10)
  const { data: orderId, error } = await supabase.rpc("create_order", {
    p_kind: kind,
    p_ref: ref,
    p_travel_date: /^\d{4}-\d{2}-\d{2}$/.test(travelDate) ? travelDate : null,
    p_participants: Math.floor(Number(form.get("participants") || 1)),
    p_quantity: Math.floor(Number(form.get("quantity") || 1)),
    p_payment_plan: form.get("payment_plan") === "deposit" ? "deposit" : "full",
    p_contact_name: text(form, "contact_name", 120),
    p_contact_email: text(form, "contact_email", 160),
    p_contact_phone: text(form, "contact_phone", 40),
    p_shipping_address: text(form, "shipping_address", 600) || null,
    p_notes: text(form, "notes", 1000) || null,
  })
  if (error || !orderId) go(back, message(error))
  redirect(`/akun/order/${orderId}`)
}

/** Mulai pembayaran: PayPal langsung diarahkan ke PayPal, transfer menampilkan rekening + unggah bukti. */
export async function startPayment(form: FormData) {
  const kind = form.get("target") === "booking" ? "booking" : "order"
  const id = safeUuid(form.get("id"))
  const page = targetPage(kind, id)
  await requireCsrf(form, page)
  const { supabase, user } = await requireSignedIn(page)
  if (!id) go("/akun", "Pesanan tidak valid.")
  const method = form.get("method") === "paypal" ? "paypal" : "bank_transfer"
  if (method === "paypal" && !paypalConfigured()) go(page, "PayPal belum dikonfigurasi. Gunakan transfer bank.")
  const limit = await enforceRateLimit(supabase, `pay:user:${user.id}`, 30, 3600)
  if (!limit.ok) go(page, limit.error)
  const { data: payment, error } = await supabase.rpc("start_checkout_payment", {
    p_booking: kind === "booking" ? id : null,
    p_order: kind === "order" ? id : null,
    p_method: method,
  })
  if (error || !payment) go(page, message(error))
  if (method === "bank_transfer") go(page, undefined, "Silakan transfer sesuai nominal, lalu unggah bukti transfer.")

  let approveUrl: string
  try {
    const baseUrl = await appBaseUrl()
    const order = await createPaypalOrder({
      paymentId: payment.id,
      amountUsd: Number(payment.amount_usd).toFixed(2),
      description: `BikinTour ${kind === "booking" ? "tiket boat" : "pesanan"} ${payment.purpose}`,
      returnUrl: `${baseUrl}/api/paypal/return?payment=${payment.id}`,
      cancelUrl: `${baseUrl}/api/paypal/cancel?payment=${payment.id}`,
    })
    const { error: attachError } = await createAdminClient().rpc("attach_paypal_order", { p_payment: payment.id, p_paypal_order: order.id })
    if (attachError) throw new Error(attachError.message)
    approveUrl = order.approveUrl
  } catch (err) {
    go(page, err instanceof Error ? err.message : "Gagal memulai PayPal.")
  }
  redirect(approveUrl)
}

function proofType(bytes: Uint8Array) {
  const starts = (...v: number[]) => v.every((x, i) => bytes[i] === x)
  const ascii = (s: number, n: number) => String.fromCharCode(...bytes.slice(s, s + n))
  if (starts(0xff, 0xd8, 0xff)) return ["jpg", "image/jpeg"] as const
  if (starts(0x89, 0x50, 0x4e, 0x47)) return ["png", "image/png"] as const
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return ["webp", "image/webp"] as const
  if (ascii(0, 5) === "%PDF-") return ["pdf", "application/pdf"] as const
  return null
}

export async function uploadTransferProof(form: FormData) {
  const kind = form.get("target") === "booking" ? "booking" : "order"
  const targetId = safeUuid(form.get("target_id"))
  const page = targetPage(kind, targetId)
  await requireCsrf(form, page)
  const { supabase, user } = await requireSignedIn(page)
  const paymentId = safeUuid(form.get("payment_id"))
  const sender = text(form, "sender_name", 120)
  const file = form.get("proof")
  if (!paymentId || !(file instanceof File) || !file.size) go(page, "Pilih berkas bukti transfer.")
  if (file.size > PROOF_LIMIT) go(page, "Bukti transfer maksimal 4 MB.")
  const { data: payment } = await supabase.from("checkout_payments").select("id,status,method").eq("id", paymentId).eq("customer_id", user.id).maybeSingle()
  if (!payment || payment.method !== "bank_transfer" || payment.status !== "pending") go(page, "Pembayaran tidak menunggu bukti transfer.")
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = proofType(bytes.subarray(0, 16))
  if (!type) go(page, "Format bukti harus JPG, PNG, WEBP, atau PDF.")
  const path = `${user.id}/${crypto.randomUUID()}.${type[0]}`
  const admin = createAdminClient()
  const { error: uploadError } = await admin.storage.from("payment-proofs").upload(path, bytes, { contentType: type[1], upsert: false })
  if (uploadError) go(page, "Gagal mengunggah bukti. Coba lagi.")
  const { error } = await supabase.rpc("submit_transfer_proof", { p_payment: paymentId, p_path: path, p_sender: sender })
  if (error) {
    await admin.storage.from("payment-proofs").remove([path])
    go(page, message(error))
  }
  go(page, undefined, "Bukti transfer terkirim. Admin akan memverifikasi pembayaran Anda.")
}

export async function cancelOrder(form: FormData) {
  const id = safeUuid(form.get("id"))
  const page = `/akun/order/${id}`
  await requireCsrf(form, page)
  const { supabase } = await requireSignedIn(page)
  const { error } = await supabase.rpc("cancel_own_order", { p_order: id })
  if (error) go(page, message(error))
  go(page, undefined, "Pesanan dibatalkan.")
}

// ---------- Admin ----------
const ADMIN_PAGE = "/admin/pembayaran"

export async function reviewPayment(form: FormData) {
  await requireCsrf(form, ADMIN_PAGE)
  const { supabase } = await requirePlatformAdmin(ADMIN_PAGE)
  const id = safeUuid(form.get("id"))
  const approve = form.get("decision") === "approve"
  const { error } = await supabase.rpc("review_checkout_payment", { p_payment: id, p_approve: approve, p_note: text(form, "note", 500) || null })
  if (error) go(ADMIN_PAGE, message(error))
  go(ADMIN_PAGE, undefined, approve ? "Pembayaran disetujui." : "Pembayaran ditolak.")
}

export async function recordPayment(form: FormData) {
  await requireCsrf(form, ADMIN_PAGE)
  const { supabase } = await requirePlatformAdmin(ADMIN_PAGE)
  const kind = form.get("target") === "booking" ? "booking" : "order"
  const id = safeUuid(form.get("id"))
  const { error } = await supabase.rpc("admin_record_payment", {
    p_booking: kind === "booking" ? id : null,
    p_order: kind === "order" ? id : null,
    p_method: form.get("method") === "cash" ? "cash" : "bank_transfer",
    p_reference: text(form, "reference", 200),
  })
  if (error) go(ADMIN_PAGE, message(error))
  go(ADMIN_PAGE, undefined, "Pembayaran dicatat.")
}

export async function setOrderStatus(form: FormData) {
  await requireCsrf(form, ADMIN_PAGE)
  const { supabase } = await requirePlatformAdmin(ADMIN_PAGE)
  const { error } = await supabase.rpc("admin_set_order_status", { p_order: safeUuid(form.get("id")), p_status: text(form, "status", 20) })
  if (error) go(ADMIN_PAGE, message(error))
  go(ADMIN_PAGE, undefined, "Status pesanan diperbarui.")
}

export async function savePaymentSettings(form: FormData) {
  await requireCsrf(form, ADMIN_PAGE)
  const { supabase, user } = await requirePlatformAdmin(ADMIN_PAGE)
  const rate = Number(text(form, "idr_per_usd", 20).replace(/[^\d.]/g, ""))
  if (!Number.isFinite(rate) || rate < 1000 || rate > 100000) go(ADMIN_PAGE, "Kurs IDR per USD tidak wajar.")
  const { error } = await supabase.from("payment_settings").update({
    idr_per_usd: rate,
    paypal_enabled: form.get("paypal_enabled") === "on",
    transfer_enabled: form.get("transfer_enabled") === "on",
    bank_name: text(form, "bank_name", 80),
    bank_account_number: text(form, "bank_account_number", 40),
    bank_account_name: text(form, "bank_account_name", 120),
    transfer_note: text(form, "transfer_note", 500),
    updated_at: new Date().toISOString(),
    updated_by: user.id,
  }).eq("id", true)
  if (error) go(ADMIN_PAGE, message(error))
  go(ADMIN_PAGE, undefined, "Pengaturan pembayaran disimpan.")
}
