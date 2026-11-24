import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { safePath } from "@/lib/session"
import { supabaseEnv } from "@/lib/supabase/server"

/**
 * Sesi dari kode OAuth/PKCE atau token_hash recovery (tautan same-origin di email).
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const code = url.searchParams.get("code")
  const tokenHash = url.searchParams.get("token_hash")
  const type = url.searchParams.get("type")
  const next = safePath(url.searchParams.get("next") || "/akun", "/akun")
  const origin = url.origin

  const env = supabaseEnv()
  if (!env) {
    return NextResponse.redirect(
      new URL("/masuk?error=" + encodeURIComponent("Koneksi Supabase belum tersedia."), origin),
    )
  }

  if (!code && !(tokenHash && type)) {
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

  let error = null
  if (tokenHash && type === "recovery") {
    const result = await supabase.auth.verifyOtp({
      type: "recovery",
      token_hash: tokenHash,
    })
    error = result.error
  } else if (code) {
    const result = await supabase.auth.exchangeCodeForSession(code)
    error = result.error
  } else {
    return NextResponse.redirect(new URL("/masuk?error=" + encodeURIComponent("Tautan tidak valid."), origin))
  }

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
