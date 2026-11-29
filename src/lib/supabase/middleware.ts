import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { csrfCookie, newCsrfToken } from "@/lib/csrf-edge"

function buildCsp(nonce: string) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    // Tanpa 'unsafe-inline': style lewat file CSS + nonce untuk injeksi framework.
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "media-src 'self'",
    "frame-src https://www.youtube-nocookie.com",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    // Redirect checkout ke halaman persetujuan PayPal.
    "form-action 'self' https://www.paypal.com https://www.sandbox.paypal.com",
  ].join("; ")
}

function ensureCsrf(request: NextRequest, response: NextResponse) {
  const existing = request.cookies.get(csrfCookie)?.value
  if (existing && existing.length >= 16) return existing
  const token = newCsrfToken()
  request.cookies.set(csrfCookie, token)
  response.cookies.set(csrfCookie, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 8,
  })
  return token
}

export async function updateSession(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64")
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set("x-nonce", nonce)

  let response = NextResponse.next({
    request: { headers: requestHeaders },
  })
  response.headers.set("Content-Security-Policy", buildCsp(nonce))
  ensureCsrf(request, response)

  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY
  if (!url || !key) return response

  const supabase = createServerClient(url, key, {
    cookieOptions: {
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({
          request: { headers: requestHeaders },
        })
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options)
        })
        response.headers.set("Content-Security-Policy", buildCsp(nonce))
        ensureCsrf(request, response)
      },
    },
  })

  await supabase.auth.getUser()
  return response
}
