"use server"

import { createHash } from "node:crypto"
import { revalidatePath } from "next/cache"
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { isLocale, localeCookie, type Locale } from "@/i18n/config"
import { brand } from "@/lib/brand"
import {
  appBaseUrl,
  hashEmailToken,
  inviteEmailHtml,
  newEmailToken,
  sanitizeEmailSubject,
  sendResendEmail,
  verificationEmailHtml,
} from "@/lib/email"
import { witaInputToIso } from "@/lib/format"
import { generateAiTourPlan } from "@/lib/openrouter"
import { safePath, type SessionContext } from "@/lib/session"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

async function requireSignedIn(back: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) go(`/masuk?next=${encodeURIComponent(back)}`)
  return { supabase, user }
}

async function requirePlatformStaff(back: string) {
  const { supabase, user } = await requireSignedIn(back)
  const { data: ctx, error } = await supabase.rpc("session_context")
  const session = ctx as SessionContext | null
  if (error || !session?.platform_role) go(back, "Hanya staf platform yang boleh melakukan aksi ini.")
  return { supabase, user, ctx: session }
}

function go(path: string, error?: string, ok?: string): never {
  const params = new URLSearchParams()
  if (error) params.set("error", error)
  if (ok) params.set("ok", ok)
  const q = params.toString()
  redirect(q ? `${path}?${q}` : path)
}

function message(error: { message: string } | null) {
  return error?.message ?? "Terjadi kesalahan."
}

function hashBucket(value: string) {
  return createHash("sha256").update(value).digest("hex").slice(0, 32)
}

async function clientIp() {
  const h = await headers()
  // Hanya hop terakhir X-Forwarded-For (ditambah proxy). Jangan percaya x-real-ip klien.
  const forwarded = h.get("x-forwarded-for")
  if (forwarded) {
    const parts = forwarded.split(",").map((part) => part.trim()).filter(Boolean)
    if (parts.length > 0) return parts[parts.length - 1]!
  }
  return "unknown"
}

const localRateBuckets = new Map<string, { hits: number; windowStart: number }>()

function claimLocalRateLimit(bucket: string, limit: number, windowSeconds: number) {
  const now = Date.now()
  const current = localRateBuckets.get(bucket)
  if (!current || now - current.windowStart > windowSeconds * 1000) {
    localRateBuckets.set(bucket, { hits: 1, windowStart: now })
    return true
  }
  if (current.hits >= limit) return false
  current.hits += 1
  return true
}

async function enforceRateLimit(
  supabase: Awaited<ReturnType<typeof createClient>> | null,
  bucket: string,
  limit: number,
  windowSeconds = 3600,
  opts?: { allowLocal?: boolean },
) {
  if (supabase) {
    const { data, error } = await supabase.rpc("claim_rate_limit", {
      p_bucket: bucket,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    })
    if (!error) {
      if (!data) return { ok: false as const, error: "Terlalu banyak percobaan. Coba lagi nanti." }
      return { ok: true as const }
    }
    if (!opts?.allowLocal) return { ok: false as const, error: error.message }
  }
  if (!opts?.allowLocal) return { ok: false as const, error: "Batas laju tidak tersedia." }
  if (!claimLocalRateLimit(bucket, limit, windowSeconds)) {
    return { ok: false as const, error: "Terlalu banyak percobaan. Coba lagi nanti." }
  }
  return { ok: true as const }
}

async function enforceSignupRateLimit(
  admin: ReturnType<typeof createAdminClient>,
  bucket: string,
  limit: number,
  windowSeconds = 3600,
) {
  const { data, error } = await admin.rpc("claim_signup_rate_limit", {
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  })
  if (error) return { ok: false as const, error: error.message }
  if (!data) return { ok: false as const, error: "Terlalu banyak percobaan. Coba lagi nanti." }
  return { ok: true as const }
}

export async function setLocale(locale: Locale) {
  if (!isLocale(locale)) return
  const jar = await cookies()
  jar.set(localeCookie, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  })
  revalidatePath("/", "layout")
}

export async function signIn(formData: FormData) {
  const next = String(formData.get("next") || "/akun")
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email") || ""),
    password: String(formData.get("password") || ""),
  })
  if (error) go("/masuk", "Email atau kata sandi tidak cocok.")
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user?.email_confirmed_at) {
    await supabase.auth.signOut()
    go("/masuk", "Verifikasi email dulu sebelum masuk. Cek kotak masuk Anda.")
  }
  redirect(safePath(next))
}

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i

export async function signUp(formData: FormData) {
  const supabase = await createClient()
  const email = String(formData.get("email") || "").trim().toLowerCase()
  const password = String(formData.get("password") || "")
  const fullName = String(formData.get("full_name") || "")
  if (!email || !EMAIL_RE.test(email) || email.length > 160) go("/daftar", "Email tidak valid.")
  if (password.length < 8) go("/daftar", "Kata sandi minimal 8 karakter.")
  const ip = await clientIp()
  // Batas durable lewat service role (bukan Map in-memory per proses).
  let admin
  try {
    admin = createAdminClient()
  } catch {
    go("/daftar", "Pendaftaran sementara tidak tersedia. Coba lagi nanti.")
  }
  const ipLimit = await enforceSignupRateLimit(admin, `signup:ip:${hashBucket(ip)}`, 3, 3600)
  if (!ipLimit.ok) go("/daftar", ipLimit.error)
  const emailLimit = await enforceSignupRateLimit(admin, `signup:email:${hashBucket(email)}`, 2, 3600)
  if (!emailLimit.ok) go("/daftar", emailLimit.error)
  const sendLimit = await enforceSignupRateLimit(admin, `signup:verify-send:${hashBucket(ip)}`, 3, 3600)
  if (!sendLimit.ok) go("/daftar", sendLimit.error)
  const globalSend = await enforceSignupRateLimit(admin, "signup:verify-send:global", 15, 3600)
  if (!globalSend.ok) go("/daftar", "Pendaftaran sedang dibatasi. Coba lagi nanti.")
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName, phone: String(formData.get("phone") || "") } },
  })
  if (error) go("/daftar", error.message)
  const userId = data.user?.id
  // Jangan kirim Resend jika akun sudah ada / tidak ada identity baru (hindari spam ke alamat sembarang).
  if (!userId || !(data.user?.identities?.length)) {
    go("/masuk", undefined, "Jika email baru, cek kotak masuk untuk tautan verifikasi.")
  }
  const mailed = await issueVerificationEmail(userId, email)
  if (!mailed.ok) go("/daftar", mailed.error)
  go("/masuk", undefined, "Cek email Anda untuk tautan verifikasi, lalu masuk.")
}

async function issueVerificationEmail(userId: string, email: string) {
  const { token, hash } = newEmailToken()
  try {
    const admin = createAdminClient()
    const { error } = await admin.rpc("request_email_verification", {
      p_user: userId,
      p_email: email,
      p_token_hash: hash,
    })
    if (error) return { ok: false as const, error: error.message }
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Server verifikasi belum dikonfigurasi.",
    }
  }
  const link = `${appBaseUrl()}/verifikasi/${token}`
  const sent = await sendResendEmail({
    to: email,
    subject: `Verifikasi email ${brand.name}`,
    html: verificationEmailHtml(link),
  })
  if (!sent.ok) return { ok: false as const, error: sent.error }
  return { ok: true as const }
}

export async function confirmEmail(token: string) {
  const supabase = await createClient()
  const { error } = await supabase.rpc("confirm_email_verification", {
    p_token_hash: hashEmailToken(token),
  })
  if (error) go("/masuk", error.message)
  go("/masuk", undefined, "Email terverifikasi. Silakan masuk.")
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect("/")
}

export async function registerOperator(formData: FormData) {
  const { supabase } = await requireSignedIn("/daftar/mitra")
  const { error } = await supabase.rpc("register_operator", {
    p_legal: String(formData.get("legal_name") || ""),
    p_brand: String(formData.get("brand_name") || ""),
    p_phone: String(formData.get("phone") || ""),
    p_email: String(formData.get("email") || ""),
    p_description: String(formData.get("description") || ""),
  })
  if (error) go("/daftar/mitra", message(error))
  go("/operator", undefined, "Pengajuan mitra terkirim dan menunggu tinjauan.")
}

export async function chooseOperator(formData: FormData) {
  await requireSignedIn("/operator")
  const jar = await cookies()
  jar.set("bt_operator", String(formData.get("operator_id") || ""), { path: "/", httpOnly: true, sameSite: "lax" })
  redirect(safePath(String(formData.get("next") || "/operator"), "/operator"))
}

export async function updateProfile(formData: FormData) {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) go("/masuk")
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: String(formData.get("full_name") || ""), phone: String(formData.get("phone") || "") })
    .eq("id", data.user.id)
  if (error) go("/akun", message(error))
  go("/akun", undefined, "Profil disimpan.")
}

export async function placeBooking(formData: FormData) {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) go(`/masuk?next=/jadwal/${formData.get("departure_id")}`)
  let passengers
  try {
    passengers = readPassengers(formData)
  } catch (error) {
    go(`/jadwal/${formData.get("departure_id")}`, error instanceof Error ? error.message : "Data penumpang tidak valid.")
  }
  const legs = [
    { departure_id: String(formData.get("departure_id")), passengers },
  ]
  const returnId = String(formData.get("return_departure") || "")
  if (returnId) legs.push({ departure_id: returnId, passengers })
  const expected = Number(formData.get("expected_total") || 0)
  const { data: bookingId, error } = await supabase.rpc("create_booking", {
    p_legs: legs,
    p_contact_name: String(formData.get("contact_name") || ""),
    p_contact_email: String(formData.get("contact_email") || ""),
    p_contact_phone: String(formData.get("contact_phone") || ""),
    p_expected_total: expected,
  })
  if (error || !bookingId) go(`/jadwal/${formData.get("departure_id")}`, message(error))
  redirect(`/akun/pesanan/${bookingId}`)
}

const MAX_PASSENGERS = 20

function readPassengers(formData: FormData) {
  const raw = Number(formData.get("passenger_count") || 0)
  if (!Number.isFinite(raw) || raw < 1 || raw > MAX_PASSENGERS) {
    throw new Error(`Jumlah penumpang harus 1–${MAX_PASSENGERS}.`)
  }
  const count = Math.floor(raw)
  const passengers = []
  for (let i = 0; i < count; i += 1) {
    passengers.push({
      name: String(formData.get(`passenger_name_${i}`) || "").slice(0, 120),
      type: String(formData.get(`passenger_type_${i}`) || "adult"),
    })
  }
  return passengers
}


export async function saveBoat(formData: FormData) {
  const back = String(formData.get("back") || "/operator/boat")
  const { supabase } = await requireSignedIn(back)
  const payload = {
    operator_id: String(formData.get("operator_id")),
    name: String(formData.get("name") || ""),
    description: String(formData.get("description") || ""),
    passenger_capacity: Number(formData.get("passenger_capacity") || 0),
    facilities: String(formData.get("facilities") || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    baggage_policy: String(formData.get("baggage_policy") || ""),
    safety_info: String(formData.get("safety_info") || ""),
    is_active: formData.get("is_active") === "on",
  }
  const id = String(formData.get("id") || "")
  const query = id
    ? supabase.from("boats").update(payload).eq("id", id)
    : supabase.from("boats").insert(payload)
  const { error } = await query
  if (error) go(back, message(error))
  revalidatePath(back)
  go(back, undefined, "Boat disimpan.")
}

export async function saveRoute(formData: FormData) {
  const back = String(formData.get("back") || "/operator/rute")
  const { supabase } = await requireSignedIn(back)
  const payload = {
    operator_id: String(formData.get("operator_id")),
    origin_port_id: String(formData.get("origin_port_id")),
    destination_port_id: String(formData.get("destination_port_id")),
    name: String(formData.get("name") || ""),
    duration_minutes: Number(formData.get("duration_minutes") || 0),
    is_active: formData.get("is_active") === "on",
  }
  const { error } = await supabase.from("routes").insert(payload)
  if (error) go(back, message(error))
  go(back, undefined, "Rute disimpan.")
}

export async function saveDeparture(formData: FormData) {
  const back = String(formData.get("back") || "/operator/jadwal")
  const { supabase } = await requireSignedIn(back)
  const depart = new Date(witaInputToIso(String(formData.get("depart_at") || "")))
  const arrive = new Date(witaInputToIso(String(formData.get("arrive_at") || "")))
  const cutoffHours = Number(formData.get("cutoff_hours") || 2)
  const payload = {
    operator_id: String(formData.get("operator_id")),
    boat_id: String(formData.get("boat_id")),
    route_id: String(formData.get("route_id")),
    depart_at: depart.toISOString(),
    arrive_at: arrive.toISOString(),
    capacity: Number(formData.get("capacity") || 0),
    sell_quota: Number(formData.get("sell_quota") || 0),
    booking_cutoff_at: new Date(depart.getTime() - cutoffHours * 3600_000).toISOString(),
    status: String(formData.get("status") || "draft"),
    notes: String(formData.get("notes") || ""),
  }
  const { error } = await supabase.from("departures").insert(payload)
  if (error) go(back, message(error))
  go(back, undefined, "Jadwal disimpan.")
}

export async function saveFare(formData: FormData) {
  const back = String(formData.get("back") || "/operator/harga")
  const { supabase } = await requireSignedIn(back)
  const payload = {
    operator_id: String(formData.get("operator_id")),
    route_id: String(formData.get("route_id")),
    valid_from: String(formData.get("valid_from")),
    valid_to: String(formData.get("valid_to") || "") || null,
    adult_price_idr: Number(formData.get("adult_price_idr") || 0),
    child_price_idr: Number(formData.get("child_price_idr") || 0),
    infant_price_idr: Number(formData.get("infant_price_idr") || 0),
    infant_policy: String(formData.get("infant_policy") || ""),
    infant_consumes_seat: formData.get("infant_consumes_seat") === "on",
    max_infants_per_adult: Number(formData.get("max_infants_per_adult") || 1),
    cancel_policy: String(formData.get("cancel_policy") || ""),
    reschedule_policy: String(formData.get("reschedule_policy") || ""),
    is_active: true,
  }
  const { error } = await supabase.from("fare_rules").insert(payload)
  if (error) go(back, message(error))
  go(back, undefined, "Harga disimpan. Pesanan lama tidak berubah.")
}

export async function saveOperatorProfile(formData: FormData) {
  const { supabase } = await requireSignedIn("/operator/profil")
  const id = String(formData.get("operator_id"))
  const { error } = await supabase
    .from("operators")
    .update({
      legal_name: String(formData.get("legal_name") || ""),
      brand_name: String(formData.get("brand_name") || ""),
      email: String(formData.get("email") || ""),
      phone: String(formData.get("phone") || ""),
      whatsapp: String(formData.get("whatsapp") || ""),
      address: String(formData.get("address") || ""),
      description: String(formData.get("description") || ""),
    })
    .eq("id", id)
  if (error) go("/operator/profil", message(error))
  go("/operator/profil", undefined, "Profil bisnis disimpan.")
}

export async function createOperator(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/operator")
  const brand = String(formData.get("brand_name") || "")
  const slug = brand
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || `operator-${Date.now()}`
  const { error } = await supabase.from("operators").insert({
    legal_name: String(formData.get("legal_name") || ""),
    brand_name: brand,
    slug: `${slug}-${Math.random().toString(36).slice(2, 6)}`,
    status: "draft",
    email: String(formData.get("email") || ""),
    phone: String(formData.get("phone") || ""),
    description: String(formData.get("description") || ""),
  })
  if (error) go("/admin/operator", message(error))
  go("/admin/operator", undefined, "Profil operator dibuat. Undang akun pemilik saat sudah siap.")
}

export async function setOperatorStatus(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/operator")
  const { error } = await supabase
    .from("operators")
    .update({
      status: String(formData.get("status")),
      status_reason: String(formData.get("status_reason") || "") || null,
    })
    .eq("id", String(formData.get("operator_id")))
  if (error) go("/admin/operator", message(error))
  go("/admin/operator", undefined, "Status operator diperbarui dan tercatat di audit.")
}

export async function savePort(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/pelabuhan")
  const { error } = await supabase.from("ports").insert({
    name: String(formData.get("name") || ""),
    city: String(formData.get("city") || ""),
    province: String(formData.get("province") || ""),
    code: String(formData.get("code") || "") || null,
  })
  if (error) go("/admin/pelabuhan", message(error))
  go("/admin/pelabuhan", undefined, "Pelabuhan masuk ke master.")
}

export async function requestPort(formData: FormData) {
  const { supabase } = await requireSignedIn("/operator/rute")
  const { error } = await supabase.from("port_requests").insert({
    operator_id: String(formData.get("operator_id")),
    name: String(formData.get("name") || ""),
    city: String(formData.get("city") || ""),
    province: String(formData.get("province") || ""),
    note: String(formData.get("note") || ""),
  })
  if (error) go("/operator/rute", message(error))
  go("/operator/rute", undefined, "Usulan pelabuhan dikirim ke admin.")
}

export async function reviewPort(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/pelabuhan")
  const { error } = await supabase.rpc("review_port_request", {
    p_id: String(formData.get("id")),
    p_approve: formData.get("approve") === "yes",
    p_note: String(formData.get("note") || ""),
  })
  if (error) go("/admin/pelabuhan", message(error))
  go("/admin/pelabuhan", undefined, "Pengajuan pelabuhan diproses.")
}

export async function saveCommission(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/komisi")
  const operator = String(formData.get("operator_id") || "")
  const { error } = await supabase.from("commission_rules").insert({
    operator_id: operator || null,
    commission_bps: Number(formData.get("commission_bps") || 0),
    service_fee_bps: Number(formData.get("service_fee_bps") || 0),
    service_fee_flat_idr: Number(formData.get("service_fee_flat_idr") || 0),
    valid_from: String(formData.get("valid_from")),
  })
  if (error) go("/admin/komisi", message(error))
  go("/admin/komisi", undefined, "Aturan komisi baru berlaku untuk pesanan berikutnya.")
}

export async function checkIn(formData: FormData) {
  const { supabase } = await requireSignedIn("/operator/checkin")
  const { error } = await supabase.rpc("check_in_ticket", {
    p_code: String(formData.get("ticket_code") || ""),
    p_departure: String(formData.get("departure_id")),
    p_method: String(formData.get("method") || "code"),
  })
  if (error) go("/operator/checkin", message(error))
  go("/operator/checkin", undefined, "Check-in tercatat. Tiket yang sama tidak bisa dipakai lagi.")
}

export async function submitChange(formData: FormData) {
  const { supabase } = await requireSignedIn("/operator/perubahan")
  const depart = String(formData.get("proposed_depart_at") || "")
  const arrive = String(formData.get("proposed_arrive_at") || "")
  const { error } = await supabase.rpc("submit_change_request", {
    p_departure: String(formData.get("departure_id")),
    p_type: String(formData.get("request_type")),
    p_depart: depart ? witaInputToIso(depart) : null,
    p_arrive: arrive ? witaInputToIso(arrive) : null,
    p_boat: String(formData.get("proposed_boat_id") || "") || null,
    p_reason: String(formData.get("reason") || ""),
  })
  if (error) go("/operator/perubahan", message(error))
  go("/operator/perubahan", undefined, "Pengajuan tercatat. Perubahan pada pesanan aktif menunggu admin.")
}

export async function reviewChange(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/perubahan")
  const { error } = await supabase.rpc("review_change_request", {
    p_id: String(formData.get("id")),
    p_approve: formData.get("approve") === "yes",
    p_note: String(formData.get("note") || ""),
  })
  if (error) go("/admin/perubahan", message(error))
  go("/admin/perubahan", undefined, "Keputusan perubahan disimpan dan pelanggan diberi notifikasi.")
}

export async function buildSettlement(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/settlement")
  const { error } = await supabase.rpc("build_settlement", {
    p_operator: String(formData.get("operator_id")),
    p_start: String(formData.get("period_start")),
    p_end: String(formData.get("period_end")),
  })
  if (error) go("/admin/settlement", message(error))
  go("/admin/settlement", undefined, "Settlement disusun dari transaksi yang belum pernah dihitung.")
}

export async function markSettlementPaid(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/settlement")
  const { error } = await supabase.rpc("mark_settlement_paid", {
    p_id: String(formData.get("id")),
    p_reference: String(formData.get("reference") || ""),
    p_note: String(formData.get("note") || ""),
  })
  if (error) go("/admin/settlement", message(error))
  go("/admin/settlement", undefined, "Transfer dicatat. Status baru sekarang sudah dibayar.")
}

export async function refundItem(formData: FormData) {
  const back = String(formData.get("back") || "/admin/booking")
  const { supabase } = await requirePlatformStaff(back)
  const { error } = await supabase.rpc("refund_booking_item", {
    p_item: String(formData.get("item_id")),
    p_reason: String(formData.get("reason") || ""),
  })
  if (error) go(back, message(error))
  go(back, undefined, "Refund dicatat. Jika item sudah masuk settlement, penyesuaian dibuat.")
}

export async function adminBooking(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/booking")
  let passengers
  try {
    passengers = readPassengers(formData)
  } catch (error) {
    go("/admin/booking", error instanceof Error ? error.message : "Data penumpang tidak valid.")
  }
  const { data, error } = await supabase.rpc("admin_create_booking", {
    p_legs: [{ departure_id: String(formData.get("departure_id")), passengers }],
    p_contact_name: String(formData.get("contact_name") || ""),
    p_contact_email: String(formData.get("contact_email") || ""),
    p_contact_phone: String(formData.get("contact_phone") || ""),
    p_customer: String(formData.get("customer_id") || "") || null,
    p_mark_paid: formData.get("mark_paid") === "on",
    p_reference: String(formData.get("reference") || "manual-admin"),
  })
  if (error) go("/admin/booking", message(error))
  go("/admin/booking", undefined, `Pesanan manual ${data} dibuat atas nama operator pemilik jadwal.`)
}

export async function savePackage(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/paket")
  const title = String(formData.get("title") || "")
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  const { error } = await supabase.from("tour_packages").insert({
    operator_id: String(formData.get("operator_id") || "") || null,
    title,
    slug: `${slug}-${Math.random().toString(36).slice(2, 6)}`,
    summary: String(formData.get("summary") || ""),
    description: String(formData.get("description") || ""),
    price_idr: Number(formData.get("price_idr") || 0),
    duration_label: String(formData.get("duration_label") || ""),
    is_published: formData.get("is_published") === "on",
  })
  if (error) go("/admin/paket", message(error))
  go("/admin/paket", undefined, "Paket tersimpan di katalog yang sama dengan situs publik.")
}

export async function createAiTour(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/masuk?next=${encodeURIComponent("/paket/ai")}`)
  if (!user.email_confirmed_at) go("/paket/ai", "Verifikasi email dulu sebelum memakai paket AI.")

  const origin = String(formData.get("origin") || "").trim().slice(0, 80)
  const destination = String(formData.get("destination") || "").trim().slice(0, 80)
  const days = Number(formData.get("days") || 0)
  const travelers = Number(formData.get("travelers") || 0)
  const budgetRaw = String(formData.get("budget_idr") || "").replace(/\D/g, "")
  const budgetIdr = budgetRaw ? Number(budgetRaw) : null
  const interests = String(formData.get("interests") || "").trim().slice(0, 400)

  if (!origin || !destination) go("/paket/ai", "Isi kota asal dan tujuan.")
  if (!Number.isFinite(days) || days < 1 || days > 14) go("/paket/ai", "Durasi harus 1–14 hari.")
  if (!Number.isFinite(travelers) || travelers < 1 || travelers > 20) go("/paket/ai", "Penumpang harus 1–20 orang.")

  const ip = await clientIp()
  const ipLimit = await enforceRateLimit(supabase, `ai:ip:${hashBucket(ip)}`, 5, 3600)
  if (!ipLimit.ok) go("/paket/ai", ipLimit.error)
  try {
    const admin = createAdminClient()
    const { data: globalOk, error: globalError } = await admin.rpc("claim_ai_global_rate_limit", {
      p_limit: 40,
      p_window_seconds: 3600,
    })
    if (globalError || !globalOk) go("/paket/ai", "Kuota AI platform sedang penuh. Coba lagi nanti.")
  } catch {
    go("/paket/ai", "Layanan AI sementara tidak tersedia.")
  }

  const { data: planId, error: reserveError } = await supabase.rpc("reserve_ai_tour_plan", {
    p_origin: origin,
    p_destination: destination,
    p_days: days,
    p_travelers: travelers,
    p_budget: budgetIdr ?? 0,
    p_interests: interests,
  })
  if (reserveError || !planId) go("/paket/ai", message(reserveError))

  const since = new Date().toISOString()
  const [{ data: ports }, { data: packages }, { data: departures }] = await Promise.all([
    supabase.from("ports").select("city, name").eq("is_active", true).order("city").limit(40),
    supabase
      .from("tour_packages")
      .select("title, summary, price_idr, duration_label")
      .eq("is_published", true)
      .order("title")
      .limit(8),
    supabase
      .from("public_departures")
      .select("id, origin_city, destination_city, depart_at, brand_name, boat_name, adult_price_idr, seats_left")
      .gte("depart_at", since)
      .order("depart_at")
      .limit(24),
  ])

  let generated
  try {
    generated = await generateAiTourPlan({
      origin,
      destination,
      days,
      travelers,
      budgetIdr,
      interests,
      ports: ports ?? [],
      packages: packages ?? [],
      departures: departures ?? [],
    })
  } catch (error) {
    await supabase.rpc("release_ai_tour_plan", { p_id: planId })
    go("/paket/ai", error instanceof Error ? error.message : "Gagal menyusun paket AI.")
  }

  const { error } = await supabase.rpc("finalize_ai_tour_plan", {
    p_id: planId,
    p_plan: generated.plan,
    p_model: generated.model,
  })
  if (error) {
    await supabase.rpc("release_ai_tour_plan", { p_id: planId })
    go("/paket/ai", message(error))
  }
  redirect(`/paket/ai/${planId}`)
}

export async function inviteMember(formData: FormData) {
  const { supabase } = await requireSignedIn("/operator/tim")
  const email = String(formData.get("email") || "").trim().toLowerCase()
  const operatorId = String(formData.get("operator_id"))
  if (!email || !EMAIL_RE.test(email)) go("/operator/tim", "Email undangan tidak valid.")
  const inviteLimit = await enforceRateLimit(supabase, `invite:op:${operatorId}`, 5, 3600)
  if (!inviteLimit.ok) go("/operator/tim", inviteLimit.error)
  const { data, error } = await supabase.rpc("create_operator_invite", {
    p_operator: operatorId,
    p_email: email,
    p_role: String(formData.get("role") || "operator_staff"),
  })
  if (error || !data) go("/operator/tim", message(error))
  const { data: operator } = await supabase.from("operators").select("brand_name").eq("id", operatorId).maybeSingle()
  const brandName = sanitizeEmailSubject(operator?.brand_name || brand.name)
  const link = `${appBaseUrl()}/undang/${data}`
  const sent = await sendResendEmail({
    to: email,
    subject: `Undangan tim ${brandName}`,
    html: inviteEmailHtml(brandName, link),
  })
  if (!sent.ok) go("/operator/tim", `Undangan dibuat, tetapi email gagal dikirim: ${sent.error}`)
  go("/operator/tim", undefined, `Undangan dikirim ke ${email}. Token tidak ditampilkan di halaman.`)
}

export async function acceptInvite(formData: FormData) {
  const token = String(formData.get("token") || "")
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/masuk?next=${encodeURIComponent(`/undang/${token}`)}`)
  if (!user.email_confirmed_at) {
    go(`/undang/${token}`, "Verifikasi email dulu sebelum menerima undangan.")
  }
  const { error } = await supabase.rpc("accept_operator_invite", { p_token: token })
  if (error) go(`/undang/${token}`, message(error))
  go("/operator", undefined, "Akun terhubung ke profil operator.")
}

export async function reviewDocument(formData: FormData) {
  const { supabase } = await requirePlatformStaff("/admin/operator")
  const { error } = await supabase.rpc("review_document", {
    p_id: String(formData.get("id")),
    p_status: String(formData.get("status")),
    p_note: String(formData.get("note") || ""),
  })
  if (error) go("/admin/operator", message(error))
  go("/admin/operator", undefined, "Hasil pemeriksaan dokumen disimpan.")
}

export async function uploadDocument(formData: FormData) {
  const { supabase } = await requireSignedIn("/operator/profil")
  const operatorId = String(formData.get("operator_id"))
  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) go("/operator/profil", "Pilih berkas dokumen.")
  if (file.size > 10 * 1024 * 1024) go("/operator/profil", "Berkas terlalu besar (maks 10 MB).")
  const path = `${operatorId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "")}`
  const bytes = new Uint8Array(await file.arrayBuffer())
  const stored = await supabase.storage.from("operator-documents").upload(path, bytes, {
    contentType: file.type || "application/pdf",
  })
  if (stored.error) go("/operator/profil", stored.error.message)
  const { error } = await supabase.from("operator_documents").insert({
    operator_id: operatorId,
    doc_type: String(formData.get("doc_type") || "operasional"),
    storage_path: path,
    file_name: file.name,
    uploaded_by: (await supabase.auth.getUser()).data.user?.id,
  })
  if (error) go("/operator/profil", message(error))
  go("/operator/profil", undefined, "Dokumen diunggah. Statusnya belum diperiksa, bukan terverifikasi.")
}

export async function markRead(formData: FormData) {
  const { supabase, user } = await requireSignedIn("/akun")
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", String(formData.get("id")))
    .eq("user_id", user.id)
  redirect("/akun")
}
