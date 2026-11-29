import { headers } from "next/headers"

/** Alamat publik aplikasi untuk URL kembali dari PayPal. Utamakan APP_BASE_URL. */
export async function appBaseUrl() {
  const configured = process.env.APP_BASE_URL?.trim()
  if (configured) return configured.replace(/\/$/, "")
  const h = await headers()
  const host = h.get("x-forwarded-host") || h.get("host") || "127.0.0.1:4317"
  const proto = h.get("x-forwarded-proto") || (/^(127\.0\.0\.1|localhost)/.test(host) ? "http" : "https")
  return `${proto}://${host}`
}
