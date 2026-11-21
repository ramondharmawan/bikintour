import { createHash, randomBytes } from "node:crypto"
import { Resend } from "resend"
import { brand } from "@/lib/brand"

export function appBaseUrl() {
  const fallback = process.env.NODE_ENV === "production" ? "https://bikintour.apps.grok.bot" : "http://127.0.0.1:4317"
  return (process.env.APP_BASE_URL || fallback).replace(/\/$/, "")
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

export async function sendResendEmail(input: { to: string; subject: string; html: string }) {
  const key = process.env.RESEND_API_KEY
  if (!key) {
    return { ok: false as const, error: "RESEND_API_KEY belum diatur." }
  }
  const resend = new Resend(key)
  const result = await resend.emails.send({
    from: fromAddress(),
    to: input.to,
    subject: input.subject,
    html: input.html,
  })
  if (result.error) {
    return { ok: false as const, error: result.error.message }
  }
  return { ok: true as const }
}

export function verificationEmailHtml(link: string) {
  return `
    <p>Halo,</p>
    <p>Konfirmasikan email Anda untuk memakai ${brand.name}.</p>
    <p><a href="${link}">Verifikasi email</a></p>
    <p>Tautan berlaku 24 jam. Jika Anda tidak mendaftar, abaikan email ini.</p>
  `
}

export function inviteEmailHtml(brandName: string, link: string) {
  return `
    <p>Halo,</p>
    <p>Anda diundang bergabung ke operator <strong>${brandName}</strong> di ${brand.name}.</p>
    <p><a href="${link}">Terima undangan</a></p>
    <p>Masuk atau daftar dulu dengan email yang sama, lalu buka tautan ini.</p>
  `
}
