/** Util CSRF aman untuk Edge (middleware) — tanpa node:crypto. */

export const csrfCookie = "bt_csrf"

export function newCsrfToken() {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

export function csrfMatches(cookieToken: string | undefined, formToken: string | undefined) {
  if (!cookieToken || !formToken) return false
  if (cookieToken.length < 16 || formToken.length < 16) return false
  return cookieToken === formToken
}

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
