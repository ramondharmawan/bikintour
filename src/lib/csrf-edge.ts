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

function addOrigin(allowed: Set<string>, value: string | null | undefined) {
  if (!value) return
  try {
    allowed.add(new URL(value).origin)
  } catch {
    // abaikan host yang tidak valid
  }
}

/**
 * Asal browser harus sama dengan asal yang pengguna buka.
 * Di hosting, request.url sering http internal sementara Origin browser https publik.
 */
export function sameOriginPost(request: Request) {
  const url = new URL(request.url)
  const allowed = new Set<string>([url.origin])
  const nextUrl = (request as Request & { nextUrl?: URL }).nextUrl
  if (nextUrl) allowed.add(nextUrl.origin)

  const base = process.env.APP_BASE_URL
  addOrigin(allowed, base)
  for (const host of [url.hostname, "bikintour.apps.grok.bot"]) {
    if (!host) continue
    allowed.add(`https://${host}`)
    if (host === "localhost" || host.startsWith("127.")) allowed.add(`http://${host}`)
  }
  const headerHost = request.headers.get("host")?.split(",")[0]?.trim()
  if (headerHost && !headerHost.includes("/")) {
    addOrigin(allowed, `https://${headerHost}`)
    if (headerHost.startsWith("localhost") || headerHost.startsWith("127.")) {
      addOrigin(allowed, `http://${headerHost}`)
    }
  }

  const candidate = request.headers.get("origin") || request.headers.get("referer")
  if (!candidate) return false
  try {
    return allowed.has(new URL(candidate).origin)
  } catch {
    return false
  }
}
