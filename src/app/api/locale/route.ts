import { NextResponse } from "next/server"
import { isLocale, localeCookie } from "@/i18n/config"
import { safePath } from "@/lib/session"

function publicOrigin(request: Request) {
  const host = request.headers.get("host")?.split(":")[0]?.toLowerCase()
  if (host === "bikintour.com" || host === "www.bikintour.com") return `https://${host}`
  return "https://bikintour.com"
}

export async function GET(request: Request) {
  // Di belakang proxy, request.url memakai alamat internal. Pakai Host yang diteruskan Caddy.
  const origin = publicOrigin(request)
  const url = new URL(request.url)
  const locale = url.searchParams.get("lang")
  const next = safePath(url.searchParams.get("next") || "/", "/")
  const target = new URL(next, origin)
  if (target.origin !== origin) {
    return NextResponse.redirect(new URL("/", origin))
  }
  if (!isLocale(locale)) {
    return NextResponse.redirect(target)
  }
  const response = NextResponse.redirect(target)
  response.cookies.set(localeCookie, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  })
  return response
}
