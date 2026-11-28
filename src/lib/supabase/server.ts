import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"

export function supabaseEnv() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY
  if (!url || !key) return null
  return { url, key }
}

export async function createClient() {
  const env = supabaseEnv()
  if (!env) {
    throw new Error("SUPABASE_URL dan SUPABASE_ANON_KEY belum diatur.")
  }
  const cookieStore = await cookies()
  return createServerClient(env.url, env.key, {
    cookieOptions: {
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options)
          })
        } catch {
          // Dipanggil dari Server Component. Middleware yang menyegarkan sesi.
        }
      },
    },
  })
}
