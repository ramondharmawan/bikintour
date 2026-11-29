import { createHash, randomBytes } from "node:crypto"
import { Resend } from "resend"
import { brand } from "@/lib/brand"

/** Asal untuk redirect. Di produksi, abaikan host internal proxy. */
export function responseOrigin(requestOrigin: string) {
  if (process.env.NODE_ENV !== "production") return requestOrigin
  try {
    const url = new URL(requestOrigin)
    if (url.hostname === "bikintour.apps.grok.bot") return url.origin
  } catch {
    // pakai APP_BASE_URL
  }
  return appBaseUrl()
}

export function appBaseUrl() {
  const fallback = process.env.NODE_ENV === "production" ? "https://bikintour.apps.grok.bot" : "http://127.0.0.1:4317"
  const raw = process.env.APP_BASE_URL
  if (!raw) return fallback
  try {
    const url = new URL(raw)
    const local = url.hostname === "localhost" || url.hostname.startsWith("127.")
    if (process.env.NODE_ENV === "production" && local) return fallback
    return url.origin
  } catch {
    return fallback
  }
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

export function sanitizeEmailSubject(value: string) {
  return value.replace(/[\r\n\u0000]/g, " ").trim().slice(0, 120)
}

export function newEmailToken() {
  const token = randomBytes(32).toString("hex")
  const hash = createHash("sha256").update(token).digest("hex")
  return { token, hash }
}

export function hashEmailToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

function fromAddress() {
  return process.env.RESEND_FROM_EMAIL || `${brand.name} <onboarding@resend.dev>`
}

function safeAppLink(link: string) {
  const base = appBaseUrl()
  try {
    const url = new URL(link)
    const allowed = new URL(base)
    if (url.origin !== allowed.origin) return base
    if (!url.pathname.startsWith("/")) return base
    return url.toString()
  } catch {
    return base
  }
}

export async function sendResendEmail(input: { to: string; subject: string; html: string }) {
  const key = process.env.RESEND_API_KEY
  if (!key) {
    return { ok: false as const, error: "RESEND_API_KEY belum diatur." }
  }
  const resend = new Resend(key)
  const result = await resend.emails.send({
    from: fromAddress(),
    to: input.to,
    subject: sanitizeEmailSubject(input.subject),
    html: input.html,
  })
  if (result.error) {
    return { ok: false as const, error: result.error.message }
  }
  return { ok: true as const }
}

export function verificationEmailHtml(link: string) {
  const safeLink = escapeHtml(safeAppLink(link))
  return `
    <p>Halo,</p>
    <p>Konfirmasikan email Anda untuk memakai ${escapeHtml(brand.name)}.</p>
    <p><a href="${safeLink}">Verifikasi email</a></p>
    <p>Tautan berlaku 24 jam. Jika Anda tidak mendaftar, abaikan email ini.</p>
  `
}

export function inviteEmailHtml(brandName: string, link: string) {
  const safeBrand = escapeHtml(brandName.slice(0, 80))
  const safeLink = escapeHtml(safeAppLink(link))
  return `
    <p>Halo,</p>
    <p>Anda diundang bergabung ke operator <strong>${safeBrand}</strong> di ${escapeHtml(brand.name)}.</p>
    <p><a href="${safeLink}">Terima undangan</a></p>
    <p>Masuk atau daftar dulu dengan email yang sama, lalu buka tautan ini.</p>
  `
}

export function reviewReminderEmailHtml(person: string, title: string, link: string) {
  const name = escapeHtml(person.split(" ")[0]?.slice(0, 40) || "")
  const trip = escapeHtml(title.slice(0, 160))
  const safeLink = escapeHtml(safeAppLink(link))
  return `
    <p>Halo ${name},</p>
    <p>Perjalanan <strong>${trip}</strong> sudah lewat. Kalau berkenan, tulis ulasan singkat di ${escapeHtml(brand.name)}. Satu pesanan hanya satu ulasan.</p>
    <p><a href="${safeLink}">Tulis ulasan</a></p>
    <p>Email ini dikirim sekali. Abaikan jika Anda tidak ingin menulis.</p>
  `
}

export function passwordResetEmailHtml(link: string) {
  const safeLink = escapeHtml(safeAppLink(link))
  return `
    <p>Halo,</p>
    <p>Kami menerima permintaan atur ulang kata sandi ${escapeHtml(brand.name)}.</p>
    <p><a href="${safeLink}">Atur ulang kata sandi</a></p>
    <p>Tautan berlaku terbatas. Jika Anda tidak meminta ini, abaikan email ini.</p>
  `
}
