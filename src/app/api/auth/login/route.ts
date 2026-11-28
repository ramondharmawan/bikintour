import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { csrfCookie, csrfMatches, sameOriginPost } from "@/lib/csrf-edge"
import { responseOrigin } from "@/lib/email"
import { safePath } from "@/lib/session"
import { supabaseEnv } from "@/lib/supabase/server"
import { clientIp, enforceLoginRateLimit } from "@/server/helpers"

type CookieToSet = {
  name: string
  value: string
  options?: Parameters<NextResponse["cookies"]["set"]>[2]
}

function redirectWithCookies(
  request: NextRequest,
  path: string,
  cookiesToSet: CookieToSet[],
  error?: string,
) {
  const origin = responseOrigin(request.nextUrl.origin)
  const target = new URL(path, origin)
  if (error) target.searchParams.set("error", error.slice(0, 300))
  const response = NextResponse.redirect(target, 303)
  for (const { name, value, options } of cookiesToSet) {
    response.cookies.set(name, value, options)
  }
  return response
}

export async function POST(request: NextRequest) {
  if (!sameOriginPost(request)) {
    return redirectWithCookies(request, "/masuk", [], "Permintaan masuk ditolak (asal tidak valid).")
  }

  const env = supabaseEnv()
  if (!env) {
    return redirectWithCookies(request, "/masuk", [], "Koneksi Supabase belum tersedia. Coba lagi nanti.")
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return redirectWithCookies(request, "/masuk", [], "Formulir masuk tidak valid.")
  }

  const csrfForm = String(formData.get("csrf") || "")
  const csrfFromCookie = request.cookies.get(csrfCookie)?.value
  if (!csrfMatches(csrfFromCookie, csrfForm)) {
    return redirectWithCookies(request, "/masuk", [], "Sesi formulir kedaluwarsa. Muat ulang lalu masuk lagi.")
  }

  const next = safePath(String(formData.get("next") || "/akun"), "/akun")
  const email = String(formData.get("email") || "")
    .trim()
    .slice(0, 160)
  const password = String(formData.get("password") || "")

  if (!email || !password) {
    return redirectWithCookies(request, "/masuk", [], "Email dan kata sandi wajib diisi.")
  }

  const ip = await clientIp()
  const limited = await enforceLoginRateLimit(email, ip)
  if (!limited.ok) {
    return redirectWithCookies(request, "/masuk", [], limited.error)
  }

  let pendingCookies: CookieToSet[] = []
  const supabase = createServerClient(env.url, env.key, {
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
        pendingCookies = cookiesToSet.map(({ name, value, options }) => ({
          name,
          value,
          options,
        }))
      },
    },
  })

  try {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      return redirectWithCookies(request, "/masuk", pendingCookies, "Email atau kata sandi tidak cocok.")
    }

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user?.email_confirmed_at) {
      await supabase.auth.signOut()
      return redirectWithCookies(
        request,
        "/masuk",
        pendingCookies,
        "Verifikasi email dulu sebelum masuk. Cek kotak masuk Anda.",
      )
    }

    return redirectWithCookies(request, next, pendingCookies)
  } catch {
    return redirectWithCookies(
      request,
      "/masuk",
      pendingCookies,
      "Gagal masuk. Muat ulang halaman lalu coba lagi.",
    )
  }
}
