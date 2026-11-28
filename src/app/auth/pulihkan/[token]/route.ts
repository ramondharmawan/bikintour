import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { responseOrigin } from "@/lib/email"
import { unsealRecoveryToken } from "@/lib/recovery-seal"
import { supabaseEnv } from "@/lib/supabase/server"

function publicOrigin(request: NextRequest) {
  return responseOrigin(request.nextUrl.origin)
}

/**
 * Tukar blob recovery tersimpan di path (bukan query token_hash) menjadi sesi,
 * lalu redirect ke URL bersih tanpa kredensial di query/history lanjutan.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params
  const origin = publicOrigin(request)
  const hashedToken = unsealRecoveryToken(token)
  if (!hashedToken) {
    return NextResponse.redirect(
      new URL(
        "/lupa-sandi?error=" + encodeURIComponent("Tautan kedaluwarsa atau tidak valid. Minta tautan baru."),
        origin,
      ),
    )
  }

  const env = supabaseEnv()
  if (!env) {
    return NextResponse.redirect(
      new URL("/masuk?error=" + encodeURIComponent("Koneksi Supabase belum tersedia."), origin),
    )
  }

  const response = NextResponse.redirect(new URL("/atur-ulang-sandi", origin))
  // Jangan biarkan Referer membawa sisa path recovery ke aset berikutnya.
  response.headers.set("Referrer-Policy", "no-referrer")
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
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options)
        })
      },
    },
  })

  const { error } = await supabase.auth.verifyOtp({
    type: "recovery",
    token_hash: hashedToken,
  })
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
