import { randomBytes } from "node:crypto"
import { cookies } from "next/headers"

export const csrfCookie = "bt_csrf"

export function newCsrfToken() {
  return randomBytes(24).toString("base64url")
}

/** Baca token CSRF yang diset middleware (hanya baca di Server Component). */
export async function readCsrfCookie() {
  const jar = await cookies()
  return jar.get(csrfCookie)?.value || ""
}

export function csrfMatches(cookieToken: string | undefined, formToken: string | undefined) {
  if (!cookieToken || !formToken) return false
  if (cookieToken.length < 16 || formToken.length < 16) return false
  return cookieToken === formToken
}

/** Tolak cross-site POST: Origin/Referer harus cocok dengan host request. */
export function sameOriginPost(request: Request) {
  const url = new URL(request.url)
  const origin = request.headers.get("origin")
  if (origin) {
    try {
      return new URL(origin).origin === url.origin
    } catch {
      return false
    }
  }
  const referer = request.headers.get("referer")
  if (!referer) return false
  try {
    return new URL(referer).origin === url.origin
  } catch {
    return false
  }
}
