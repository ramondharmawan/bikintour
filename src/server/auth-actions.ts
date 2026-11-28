"use server"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { isLocale, localeCookie, type Locale } from "@/i18n/config"
import { brand } from "@/lib/brand"
import {
  appBaseUrl,
  hashEmailToken,
  newEmailToken,
  passwordResetEmailHtml,
  sendResendEmail,
  verificationEmailHtml,
} from "@/lib/email"
import { assertCsrfForm } from "@/lib/csrf"
import { sealRecoveryToken } from "@/lib/recovery-seal"
import { safePath } from "@/lib/session"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import {
  EMAIL_RE,
  clientIp,
  enforceLoginRateLimit,
  enforceSignupRateLimit,
  go,
  hashBucket,
  message,
  publicAuthError,
  requireCsrf,
  requireOperatorAccess,
  requireSignedIn,
  safeToken,
} from "@/server/helpers"

export async function setLocale(locale: Locale) {
  if (!isLocale(locale)) return
  const jar = await cookies()
  jar.set(localeCookie, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  })
  revalidatePath("/", "layout")
}

export async function signIn(formData: FormData) {
  // Prefer POST /api/auth/login (stabil lintas deploy). Aksi ini cadangan — wajib CSRF + same-origin.
  if (!(await assertCsrfForm(formData))) {
    go("/masuk", "Sesi formulir kedaluwarsa. Muat ulang lalu masuk lagi.")
  }
  const next = safePath(String(formData.get("next") || "/akun"), "/akun")
  try {
    const email = String(formData.get("email") || "").trim().slice(0, 160)
    const password = String(formData.get("password") || "")
    const ip = await clientIp()
    const limited = await enforceLoginRateLimit(email, ip)
    if (!limited.ok) go("/masuk", limited.error)
    const supabase = await createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) go("/masuk", "Email atau kata sandi tidak cocok.")
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user?.email_confirmed_at) {
      await supabase.auth.signOut()
      go("/masuk", "Verifikasi email dulu sebelum masuk. Cek kotak masuk Anda.")
    }
    revalidatePath("/", "layout")
    redirect(next)
  } catch (error) {
    const digest =
      error && typeof error === "object" && "digest" in error
        ? String((error as { digest?: unknown }).digest ?? "")
        : ""
    if (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_NOT_FOUND")) throw error
    go("/masuk", "Gagal masuk. Muat ulang halaman lalu coba lagi.")
  }
}

export async function signUp(formData: FormData) {
  await requireCsrf(formData, "/daftar")
  const supabase = await createClient()
  const email = String(formData.get("email") || "").trim().toLowerCase()
  const password = String(formData.get("password") || "")
  const fullName = String(formData.get("full_name") || "").slice(0, 120)
  if (!email || !EMAIL_RE.test(email) || email.length > 160) go("/daftar", "Email tidak valid.")
  if (password.length < 8 || password.length > 128) go("/daftar", "Kata sandi minimal 8 karakter.")
  const ip = await clientIp()
  let admin
  try {
    admin = createAdminClient()
  } catch {
    go("/daftar", "Pendaftaran sementara tidak tersedia. Coba lagi nanti.")
  }
  // Batas percobaan daftar dulu; kuota kirim email hanya setelah akun baru benar-benar dibuat.
  const ipLimit = await enforceSignupRateLimit(admin, `signup:ip:${hashBucket(ip)}`, 3, 3600)
  if (!ipLimit.ok) go("/daftar", ipLimit.error)
  const emailLimit = await enforceSignupRateLimit(admin, `signup:email:${hashBucket(email)}`, 2, 3600)
  if (!emailLimit.ok) go("/daftar", emailLimit.error)
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName, phone: String(formData.get("phone") || "").slice(0, 40) } },
  })
  if (error) go("/daftar", publicAuthError(error.message))
  const userId = data.user?.id
  if (!userId || !(data.user?.identities?.length)) {
    go("/masuk", undefined, "Jika email baru, cek kotak masuk untuk tautan verifikasi.")
  }
  const sendLimit = await enforceSignupRateLimit(admin, `signup:verify-send:${hashBucket(ip)}`, 3, 3600)
  if (!sendLimit.ok) {
    go("/masuk", undefined, "Akun dibuat. Pengiriman verifikasi ditunda karena batas percobaan; coba lagi nanti.")
  }
  const globalSend = await enforceSignupRateLimit(admin, "signup:verify-send:global", 15, 3600)
  if (!globalSend.ok) {
    go("/masuk", undefined, "Akun dibuat. Pengiriman verifikasi ditunda karena kapasitas platform; coba lagi nanti.")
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
  const clean = safeToken(token)
  if (!clean) go("/masuk", "Tautan verifikasi tidak valid.")
  const supabase = await createClient()
  const { error } = await supabase.rpc("confirm_email_verification", {
    p_token_hash: hashEmailToken(clean),
  })
  if (error) go("/masuk", error.message)
  go("/masuk", undefined, "Email terverifikasi. Silakan masuk.")
}

/** Minta tautan atur ulang sandi. Respons selalu generik agar tidak bocorkan keberadaan email. */
export async function requestPasswordReset(formData: FormData) {
  await requireCsrf(formData, "/lupa-sandi")
  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase()
  if (!email || !EMAIL_RE.test(email) || email.length > 160) {
    go("/lupa-sandi", "Email tidak valid.")
  }
  const ip = await clientIp()
  const ipLimit = await enforceLoginRateLimit(email, ip)
  if (!ipLimit.ok) go("/lupa-sandi", ipLimit.error)

  const genericOk =
    "Jika email terdaftar, tautan atur ulang sudah dikirim. Cek kotak masuk dan folder spam."

  try {
    const admin = createAdminClient()
    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
    })
    const hashedToken = data?.properties?.hashed_token
    if (error || !hashedToken) {
      go("/lupa-sandi", undefined, genericOk)
      return
    }

    // Blob tersimpan di path — bukan query token_hash Supabase.
    const sealed = sealRecoveryToken(hashedToken)
    const resetLink = `${appBaseUrl()}/auth/pulihkan/${sealed}`
    const sent = await sendResendEmail({
      to: email,
      subject: `Atur ulang kata sandi ${brand.name}`,
      html: passwordResetEmailHtml(resetLink),
    })
    if (!sent.ok) go("/lupa-sandi", "Pengiriman email gagal. Coba lagi nanti.")
  } catch {
    go("/lupa-sandi", "Layanan atur ulang sementara tidak tersedia. Coba lagi nanti.")
  }
  go("/lupa-sandi", undefined, genericOk)
}

export async function updatePassword(formData: FormData) {
  await requireCsrf(formData, "/atur-ulang-sandi")
  const password = String(formData.get("password") || "")
  const confirm = String(formData.get("confirm") || "")
  if (password.length < 8 || password.length > 128) {
    go("/atur-ulang-sandi", "Kata sandi minimal 8 karakter.")
  }
  if (password !== confirm) go("/atur-ulang-sandi", "Ulangan kata sandi tidak cocok.")

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) go("/lupa-sandi", "Sesi atur ulang tidak valid atau kedaluwarsa. Minta tautan baru.")

  const { error } = await supabase.auth.updateUser({ password })
  if (error) go("/atur-ulang-sandi", "Gagal menyimpan kata sandi. Coba lagi.")
  revalidatePath("/", "layout")
  go("/masuk", undefined, "Kata sandi diperbarui. Silakan masuk.")
}

export async function signOut(formData: FormData) {
  if (!(formData instanceof FormData)) redirect("/")
  await requireCsrf(formData, "/")
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect("/")
}

export async function registerOperator(formData: FormData) {
  await requireCsrf(formData, "/daftar/mitra")
  const { supabase } = await requireSignedIn("/daftar/mitra")
  const { error } = await supabase.rpc("register_operator", {
    p_legal: String(formData.get("legal_name") || "").slice(0, 160),
    p_brand: String(formData.get("brand_name") || "").slice(0, 120),
    p_phone: String(formData.get("phone") || "").slice(0, 40),
    p_email: String(formData.get("email") || "").slice(0, 160),
    p_description: String(formData.get("description") || "").slice(0, 1000),
  })
  if (error) go("/daftar/mitra", message(error))
  go("/operator", undefined, "Pengajuan mitra terkirim dan menunggu tinjauan.")
}

export async function chooseOperator(formData: FormData) {
  const next = safePath(String(formData.get("next") || "/operator"), "/operator")
  await requireCsrf(formData, next)
  const operatorId = String(formData.get("operator_id") || "").trim()
  if (!/^[0-9a-f-]{36}$/i.test(operatorId)) go("/operator", "Operator tidak valid.")
  await requireOperatorAccess("/operator", operatorId)
  const jar = await cookies()
  jar.set("bt_operator", operatorId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  })
  redirect(safePath(String(formData.get("next") || "/operator"), "/operator"))
}

export async function updateProfile(formData: FormData) {
  await requireCsrf(formData, "/akun")
  const { supabase, user } = await requireSignedIn("/akun")
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: String(formData.get("full_name") || "").slice(0, 120),
      phone: String(formData.get("phone") || "").slice(0, 40),
    })
    .eq("id", user.id)
  if (error) go("/akun", message(error))
  go("/akun", undefined, "Profil disimpan.")
}

export async function markRead(formData: FormData) {
  await requireCsrf(formData, "/akun")
  const { supabase, user } = await requireSignedIn("/akun")
  const id = String(formData.get("id") || "").trim()
  if (!/^[0-9a-f-]{36}$/i.test(id)) redirect("/akun")
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id)
  redirect("/akun")
}
