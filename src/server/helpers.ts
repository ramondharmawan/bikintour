import { createHash } from "node:crypto"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { assertCsrfForm } from "@/lib/csrf"
import { safePath, type SessionContext } from "@/lib/session"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

export const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i
export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const TOKEN_RE = /^[A-Za-z0-9_-]{8,200}$/
export const MAX_PASSENGERS = 20

export async function requireSignedIn(back: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const next = safePath(back, "/akun")
  if (!user) go(`/masuk?next=${encodeURIComponent(next)}`)
  if (!user.email_confirmed_at) {
    await supabase.auth.signOut()
    go(`/masuk?next=${encodeURIComponent(next)}`, "Verifikasi email dulu sebelum melanjutkan. Cek kotak masuk Anda.")
  }
  return { supabase, user }
}

/** Double-submit CSRF + same-origin untuk semua Server Action ber-FormData. */
export async function requireCsrf(formData: FormData, back: string) {
  if (!(await assertCsrfForm(formData))) {
    go(safePath(back, "/"), "Sesi formulir kedaluwarsa. Muat ulang halaman lalu coba lagi.")
  }
}

export async function requirePlatformStaff(back: string, adminOnly = false) {
  const { supabase, user } = await requireSignedIn(back)
  const { data: ctx, error } = await supabase.rpc("session_context")
  const session = ctx as SessionContext | null
  if (error || !session?.platform_role) {
    go(safePath(back, "/"), "Hanya staf platform yang boleh melakukan aksi ini.")
  }
  if (adminOnly && session.platform_role !== "platform_admin") {
    go(safePath(back, "/"), "Hanya admin platform yang boleh melakukan aksi ini.")
  }
  return { supabase, user, ctx: session }
}

/** Aksi berisiko tinggi: settlement, refund, tinjauan dokumen/perubahan. */
export async function requirePlatformAdmin(back: string) {
  return requirePlatformStaff(back, true)
}

/** Wajib anggota operator (atau staf platform). ID operator dari form tidak dipercaya mentah. */
export async function requireOperatorAccess(
  back: string,
  operatorId: string,
  permission?: string,
) {
  const { supabase, user } = await requireSignedIn(back)
  const safeBackPath = safePath(back, "/operator")
  if (!UUID_RE.test(operatorId)) go(safeBackPath, "Operator tidak valid.")
  const { data: ctx, error } = await supabase.rpc("session_context")
  const session = ctx as SessionContext | null
  if (error || !session) go(safeBackPath, "Sesi tidak valid.")
  // Hanya platform_admin yang boleh bertindak lintas operator; staf tidak.
  if (session.platform_role === "platform_admin") {
    return { supabase, user, ctx: session, asPlatform: true as const, membership: null }
  }
  if (session.platform_role) {
    go(safeBackPath, "Hanya admin platform yang boleh membuka data operator.")
  }
  const membership =
    (session.memberships ?? []).find((item) => item.operator_id === operatorId) ?? null
  if (!membership) go(safeBackPath, "Tidak berwenang untuk operator ini.")
  if (
    permission &&
    membership.role !== "operator_owner" &&
    !membership.permissions?.[permission]
  ) {
    go(safeBackPath, "Izin tidak mencukupi untuk aksi ini.")
  }
  return { supabase, user, ctx: session, asPlatform: false as const, membership }
}

/** Redirect lokal aman — path dari form selalu melewati safePath. */
export function go(path: string, error?: string, ok?: string): never {
  const raw = (path || "/").trim() || "/"
  const qIndex = raw.indexOf("?")
  const pathname = qIndex >= 0 ? raw.slice(0, qIndex) : raw
  const existing = qIndex >= 0 ? raw.slice(qIndex + 1) : ""
  const base = safePath(pathname, "/")
  const params = new URLSearchParams(existing)
  if (params.has("next")) {
    params.set("next", safePath(params.get("next") || "/", "/"))
  }
  if (error) params.set("error", error.slice(0, 300))
  if (ok) params.set("ok", ok.slice(0, 300))
  const q = params.toString()
  redirect(q ? `${base}?${q}` : base)
}

export function message(error: { message: string } | null) {
  return error?.message ?? "Terjadi kesalahan."
}

export function hashBucket(value: string) {
  return createHash("sha256").update(value).digest("hex").slice(0, 32)
}

export function safeUuid(value: unknown, fallback = ""): string {
  const s = String(value ?? "").trim()
  return UUID_RE.test(s) ? s : fallback
}

export function safeToken(value: unknown, fallback = ""): string {
  const s = String(value ?? "").trim()
  return TOKEN_RE.test(s) ? s : fallback
}

export function safeBack(value: unknown, fallback: string): string {
  return safePath(String(value ?? "").trim() || fallback, fallback)
}

function looksLikeIp(value: string) {
  // IPv4 atau IPv6 sederhana — tolak string kosong / header palsu aneh.
  if (value.length < 3 || value.length > 45) return false
  if (value.includes("/") || value.includes(" ")) return false
  return /^[0-9a-fA-F.:]+$/.test(value)
}

export async function clientIp() {
  const h = await headers()
  // Jangan percaya X-Forwarded-For multi-hop (klien bisa menyisipkan hop).
  // Pakai header connecting yang biasanya ditulis edge, atau XFF satu hop saja.
  const platform =
    h.get("cf-connecting-ip")?.trim() ||
    h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim()
  if (platform && looksLikeIp(platform)) return platform

  const forwarded = h.get("x-forwarded-for")
  if (forwarded) {
    const parts = forwarded.split(",").map((part) => part.trim()).filter(Boolean)
    // Satu hop = edge mengganti/menetapkan header. Multi-hop = berisiko spoof → abaikan.
    if (parts.length === 1 && looksLikeIp(parts[0]!)) return parts[0]!
  }
  return "unknown"
}

const localRateBuckets = new Map<string, { hits: number; windowStart: number }>()
const LOCAL_BUCKET_CAP = 2_000

function claimLocalRateLimit(bucket: string, limit: number, windowSeconds: number) {
  const now = Date.now()
  if (localRateBuckets.size > LOCAL_BUCKET_CAP) {
    const cutoff = now - windowSeconds * 1000
    for (const [key, value] of localRateBuckets) {
      if (value.windowStart < cutoff) localRateBuckets.delete(key)
    }
    if (localRateBuckets.size > LOCAL_BUCKET_CAP) localRateBuckets.clear()
  }
  const current = localRateBuckets.get(bucket)
  if (!current || now - current.windowStart > windowSeconds * 1000) {
    localRateBuckets.set(bucket, { hits: 1, windowStart: now })
    return true
  }
  if (current.hits >= limit) return false
  current.hits += 1
  return true
}

export async function enforceRateLimit(
  _supabase: Awaited<ReturnType<typeof createClient>> | null,
  bucket: string,
  limit: number,
  windowSeconds = 3600,
  opts?: { allowLocal?: boolean },
) {
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.rpc("claim_rate_limit", {
      p_bucket: bucket.slice(0, 120),
      p_limit: limit,
      p_window_seconds: windowSeconds,
    })
    if (!error) {
      if (!data) return { ok: false as const, error: "Terlalu banyak percobaan. Coba lagi nanti." }
      return { ok: true as const }
    }
    if (!opts?.allowLocal) return { ok: false as const, error: error.message }
  } catch (error) {
    if (!opts?.allowLocal) {
      return {
        ok: false as const,
        error: error instanceof Error ? error.message : "Batas laju tidak tersedia.",
      }
    }
  }
  if (!opts?.allowLocal) return { ok: false as const, error: "Batas laju tidak tersedia." }
  if (!claimLocalRateLimit(bucket, limit, windowSeconds)) {
    return { ok: false as const, error: "Terlalu banyak percobaan. Coba lagi nanti." }
  }
  return { ok: true as const }
}

/**
 * Batas percobaan masuk: per IP dan per email (hash).
 * Wajib RPC durable — tanpa fallback memori (gagal tertutup jika batas laju tidak siap).
 */
export async function enforceLoginRateLimit(email: string, ip: string) {
  const emailKey = `login:email:${hashBucket(email.trim().toLowerCase())}`
  const ipKey = `login:ip:${hashBucket(ip || "unknown")}`
  const emailLimit = await enforceRateLimit(null, emailKey, 10, 900)
  if (!emailLimit.ok) {
    return {
      ok: false as const,
      error:
        emailLimit.error.includes("Terlalu banyak")
          ? emailLimit.error
          : "Batas masuk sementara tidak tersedia. Coba lagi sebentar.",
    }
  }
  const ipLimit = await enforceRateLimit(null, ipKey, 30, 900)
  if (!ipLimit.ok) {
    return {
      ok: false as const,
      error:
        ipLimit.error.includes("Terlalu banyak")
          ? ipLimit.error
          : "Batas masuk sementara tidak tersedia. Coba lagi sebentar.",
    }
  }
  return { ok: true as const }
}

export function publicAuthError(raw: string | null | undefined) {
  const msg = (raw || "").toLowerCase()
  if (!msg) return "Pendaftaran gagal. Coba lagi."
  if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
    return "Tidak bisa mendaftar dengan email ini. Coba masuk atau gunakan email lain."
  }
  if (msg.includes("password") || msg.includes("weak")) {
    return "Kata sandi tidak memenuhi syarat. Gunakan minimal 8 karakter."
  }
  if (msg.includes("email") && (msg.includes("invalid") || msg.includes("valid"))) {
    return "Email tidak valid."
  }
  if (msg.includes("rate") || msg.includes("limit") || msg.includes("too many")) {
    return "Terlalu banyak percobaan. Coba lagi nanti."
  }
  return "Pendaftaran gagal. Coba lagi sebentar."
}

export async function enforceSignupRateLimit(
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

export function readPassengers(formData: FormData) {
  const raw = Number(formData.get("passenger_count") || 0)
  if (!Number.isFinite(raw) || raw < 1 || raw > MAX_PASSENGERS) {
    throw new Error(`Jumlah penumpang harus 1–${MAX_PASSENGERS}.`)
  }
  const count = Math.floor(raw)
  const passengers = []
  for (let i = 0; i < count; i += 1) {
    const type = String(formData.get(`passenger_type_${i}`) || "adult")
    passengers.push({
      name: String(formData.get(`passenger_name_${i}`) || "").slice(0, 120),
      type: type === "child" || type === "infant" ? type : "adult",
    })
  }
  return passengers
}
