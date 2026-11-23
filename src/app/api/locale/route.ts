import { NextResponse } from "next/server"
import { isLocale, localeCookie } from "@/i18n/config"
import { safePath } from "@/lib/session"

function requestOrigin(request: Request) {
  const url = new URL(request.url)
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host")
  if (!host) return url.origin
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "") ?? "http"
  return `${proto}://${host}`
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const locale = url.searchParams.get("lang")
  const next = safePath(url.searchParams.get("next") || "/", "/")
  const origin = requestOrigin(request)
  if (!isLocale(locale)) {
    return NextResponse.redirect(new URL(next, origin))
  }
  const response = NextResponse.redirect(new URL(next, origin))
  response.cookies.set(localeCookie, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  })
  return response
}
