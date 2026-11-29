import { NextResponse } from "next/server"
import { appBaseUrl } from "@/lib/app-url"
import { capturePaypalOrder } from "@/lib/paypal"
import { createAdminClient } from "@/lib/supabase/admin"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function back(path: string, key: "ok" | "error", text: string) {
  const url = new URL(path, await appBaseUrl())
  url.searchParams.set(key, text)
  return NextResponse.redirect(url, 303)
}

/**
 * PayPal mengembalikan pembeli ke sini setelah menyetujui pembayaran.
 * Token order PayPal harus cocok dengan pembayaran yang tersimpan; capture dan pelunasan dilakukan di server.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const paymentId = params.get("payment") || ""
  const token = params.get("token") || ""
  if (!UUID.test(paymentId) || !token) return back("/akun", "error", "Tautan PayPal tidak valid.")

  const admin = createAdminClient()
  const { data: payment } = await admin
    .from("checkout_payments")
    .select("id, method, status, amount_usd, paypal_order_id, booking_id, order_id")
    .eq("id", paymentId)
    .maybeSingle()
  if (!payment || payment.method !== "paypal" || payment.paypal_order_id !== token) return back("/akun", "error", "Pembayaran PayPal tidak ditemukan.")
  const page = payment.booking_id ? `/akun/pesanan/${payment.booking_id}` : `/akun/order/${payment.order_id}`
  if (payment.status === "paid") return back(page, "ok", "Pembayaran sudah diterima.")
  if (payment.status !== "pending") return back(page, "error", "Pembayaran ini tidak lagi aktif. Mulai pembayaran baru.")

  // Jangan tangkap uang bila pesanan boat sudah kedaluwarsa: tanpa capture, pembeli tidak ditagih.
  if (payment.booking_id) {
    await admin.rpc("expire_unpaid_bookings")
    const { data: booking } = await admin.from("bookings").select("status").eq("id", payment.booking_id).maybeSingle()
    if (booking?.status !== "pending_payment") return back(page, "error", "Pesanan sudah kedaluwarsa sebelum pembayaran selesai. Anda tidak ditagih.")
  }

  let capture
  try {
    capture = await capturePaypalOrder(token)
  } catch (error) {
    return back(page, "error", error instanceof Error ? error.message : "Pembayaran PayPal gagal.")
  }
  const expected = Number(payment.amount_usd).toFixed(2)
  if (capture.captureStatus !== "COMPLETED" || capture.currency !== "USD" || capture.customId !== payment.id || capture.value !== expected) {
    await admin.from("checkout_payments").update({
      status: "needs_review",
      paypal_capture_id: capture.captureId,
      review_note: `PayPal capture ${capture.captureStatus} ${capture.currency} ${capture.value}`.slice(0, 500),
    }).eq("id", payment.id)
    return back(page, "ok", "PayPal sedang memproses pembayaran. Admin akan memverifikasinya.")
  }
  const { data: settled, error } = await admin.rpc("settle_paypal_payment", { p_payment: payment.id, p_capture_id: capture.captureId, p_amount_usd: Number(capture.value) })
  if (error || !settled) return back(page, "error", "Pembayaran diterima PayPal tetapi perlu ditinjau admin. Kami akan menghubungi Anda.")
  return back(page, "ok", "Pembayaran PayPal berhasil. Terima kasih!")
}
