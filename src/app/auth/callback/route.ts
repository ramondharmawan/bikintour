import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { safePath } from "@/lib/session"
import { supabaseEnv } from "@/lib/supabase/server"

/**
 * Sesi dari kode OAuth/PKCE saja.
 * Recovery sandi memakai /auth/pulihkan/[blob] agar hashed_token tidak di query string.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const code = url.searchParams.get("code")
  const next = safePath(url.searchParams.get("next") || "/akun", "/akun")
  const origin = url.origin

  const env = supabaseEnv()
  if (!env) {
    return NextResponse.redirect(
      new URL("/masuk?error=" + encodeURIComponent("Koneksi Supabase belum tersedia."), origin),
    )
  }

  if (!code) {
    return NextResponse.redirect(new URL("/masuk?error=" + encodeURIComponent("Tautan tidak valid."), origin))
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
      new URL("/masuk?error=" + encodeURIComponent("Tautan kedaluwarsa atau sudah dipakai."), origin),
    )
  }

  return response
}
