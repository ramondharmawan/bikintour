import { NextResponse } from "next/server"
import { isLocale, localeCookie } from "@/i18n/config"
import { safePath } from "@/lib/session"

export async function GET(request: Request) {
  const url = new URL(request.url)
  // Jangan percaya x-forwarded-host dari klien — hanya origin request nyata.
  const origin = url.origin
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
