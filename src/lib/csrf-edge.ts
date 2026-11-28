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

const PUBLIC_APP_ORIGIN = "https://bikintour.apps.grok.bot"

function addOrigin(allowed: Set<string>, value: string | null | undefined) {
  if (!value) return
  try {
    allowed.add(new URL(value).origin)
  } catch {
    // abaikan host yang tidak valid
  }
}

/**
 * Asal yang boleh mengirim formulir.
 * Jangan pakai X-Forwarded-Host / X-Forwarded-Proto: proxy bisa meneruskan nilai dari klien.
 * Di hosting, request.url sering http internal sementara Origin browser adalah situs publik.
 */
export function allowedFormOrigins() {
  const allowed = new Set<string>([PUBLIC_APP_ORIGIN])
  addOrigin(allowed, process.env.APP_BASE_URL)
  if (process.env.NODE_ENV !== "production") {
    allowed.add("http://127.0.0.1:4317")
    allowed.add("http://localhost:4317")
  }
  return allowed
}

export function originAllowed(candidate: string | null | undefined, allowed = allowedFormOrigins()) {
  if (!candidate) return false
  try {
    return allowed.has(new URL(candidate).origin)
  } catch {
    return false
  }
}

export function sameOriginPost(request: Request) {
  const allowed = allowedFormOrigins()
  try {
    allowed.add(new URL(request.url).origin)
  } catch {
    // request.url tidak valid
  }
  const nextUrl = (request as Request & { nextUrl?: URL }).nextUrl
  if (nextUrl) allowed.add(nextUrl.origin)

  const candidate = request.headers.get("origin") || request.headers.get("referer")
  return originAllowed(candidate, allowed)
}
