import { cookies, headers } from "next/headers"
import { csrfCookie, csrfMatches } from "@/lib/csrf-edge"

export { csrfCookie, csrfMatches, newCsrfToken, sameOriginPost } from "@/lib/csrf-edge"

/** Baca token CSRF yang diset middleware (hanya baca di Server Component). */
export async function readCsrfCookie() {
  const jar = await cookies()
  return jar.get(csrfCookie)?.value || ""
}

/** Double-submit CSRF + same-origin untuk Server Action (cadangan login, dll.). */
export async function assertCsrfForm(formData: FormData) {
  const jar = await cookies()
  const formToken = String(formData.get("csrf") || "")
  if (!csrfMatches(jar.get(csrfCookie)?.value, formToken)) return false

  const h = await headers()
  const host = h.get("x-forwarded-host") || h.get("host")
  if (!host) return false
  const proto = (h.get("x-forwarded-proto") || "https").split(",")[0]?.trim() || "https"
  const expected = `${proto}://${host}`

  const origin = h.get("origin")
  if (origin) {
    try {
      return new URL(origin).origin === new URL(expected).origin
    } catch {
      return false
    }
  }
  const referer = h.get("referer")
  if (!referer) return false
  try {
    return new URL(referer).origin === new URL(expected).origin
  } catch {
    return false
  }
}
