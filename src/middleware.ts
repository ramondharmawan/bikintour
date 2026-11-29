import { NextResponse, type NextRequest } from "next/server"
import { updateSession } from "@/lib/supabase/middleware"

/** Domain utama dari APP_BASE_URL, mis. "bikintour.com". */
function canonicalHost() {
  try {
    return process.env.APP_BASE_URL ? new URL(process.env.APP_BASE_URL).host.toLowerCase() : null
  } catch {
    return null
  }
}

export async function middleware(request: NextRequest) {
  // www.<domain> dialihkan ke domain utama. Tanpa ini, login dan form lain macet:
  // server me-redirect ke domain utama, lalu CSP form-action 'self' memblokirnya di browser.
  const canonical = canonicalHost()
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim().toLowerCase()
  if (canonical && !canonical.startsWith("www.") && host === `www.${canonical}`) {
    const target = new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, `https://${canonical}`)
    return NextResponse.redirect(target, 308)
  }
  return updateSession(request)
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
