import { NextResponse, type NextRequest } from "next/server"
import { createServerClient } from "@supabase/ssr"
import { safePath } from "@/lib/session"
import { supabaseEnv } from "@/lib/supabase/server"

/**
 * Tukar kode recovery/oauth Supabase menjadi sesi cookie, lalu redirect lokal aman.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const code = url.searchParams.get("code")
  const next = safePath(url.searchParams.get("next") || "/akun", "/akun")
  const origin = url.origin

  if (!code) {
    return NextResponse.redirect(new URL("/masuk?error=" + encodeURIComponent("Tautan tidak valid."), origin))
  }

  const env = supabaseEnv()
  if (!env) {
    return NextResponse.redirect(
      new URL("/masuk?error=" + encodeURIComponent("Koneksi Supabase belum tersedia."), origin),
    )
  }

  const response = NextResponse.redirect(new URL(next, origin))
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options)
        })
      },
    },
  })

  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) {
    return NextResponse.redirect(
      new URL(
        "/lupa-sandi?error=" + encodeURIComponent("Tautan kedaluwarsa atau sudah dipakai. Minta tautan baru."),
        origin,
      ),
    )
  }

  return response
}
