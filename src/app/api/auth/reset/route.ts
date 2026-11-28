import { NextResponse, type NextRequest } from "next/server"
import { csrfCookie, csrfMatches, sameOriginPost } from "@/lib/csrf-edge"
import { responseOrigin } from "@/lib/email"
import { clientIp, enforceLoginRateLimit, EMAIL_RE } from "@/server/helpers"
import { deliverPasswordReset } from "@/server/password-reset"

function redirectTo(request: NextRequest, error?: string, ok?: string) {
  const target = new URL("/lupa-sandi", responseOrigin(request.nextUrl.origin))
  if (error) target.searchParams.set("error", error.slice(0, 300))
  if (ok) target.searchParams.set("ok", ok.slice(0, 300))
  return NextResponse.redirect(target, 303)
}

export async function POST(request: NextRequest) {
  if (!sameOriginPost(request)) {
    return redirectTo(request, "Permintaan ditolak (asal tidak valid).")
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return redirectTo(request, "Formulir tidak valid.")
  }

  const csrfForm = String(formData.get("csrf") || "")
  const csrfFromCookie = request.cookies.get(csrfCookie)?.value
  if (!csrfMatches(csrfFromCookie, csrfForm)) {
    return redirectTo(request, "Sesi formulir kedaluwarsa. Muat ulang lalu coba lagi.")
  }

  const email = String(formData.get("email") || "")
    .trim()
    .toLowerCase()
    .slice(0, 160)
  if (!email || !EMAIL_RE.test(email)) {
    return redirectTo(request, "Email tidak valid.")
  }

  const ip = await clientIp()
  const limited = await enforceLoginRateLimit(email, ip)
  if (!limited.ok) return redirectTo(request, limited.error)

  const result = await deliverPasswordReset(email)
  if (result.error) return redirectTo(request, result.error)
  return redirectTo(request, undefined, result.ok)
}
