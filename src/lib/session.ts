import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"

export type Membership = {
  operator_id: string
  role: string
  brand_name: string
  status: string
  permissions: Record<string, boolean>
}

export type SessionContext = {
  user_id: string | null
  platform_role: string | null
  full_name: string | null
  can_claim_admin: boolean
  memberships: Membership[]
}

export async function getSession() {
  try {
    const supabase = await createClient()
    const { data, error: userError } = await supabase.auth.getUser()
    if (userError) return { supabase, user: null, ctx: null }
    const user = data.user
    let ctx: SessionContext | null = null
    if (user) {
      const result = await supabase.rpc("session_context")
      if (!result.error && result.data) {
        ctx = result.data as SessionContext
      }
    }
    return { supabase, user, ctx }
  } catch {
    return { supabase: null, user: null, ctx: null }
  }
}

export function safePath(value: string, fallback = "/akun") {
  let path = value.trim()
  try {
    path = decodeURIComponent(path)
  } catch {
    return fallback
  }
  path = path.replace(/\\/g, "")
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("://") ||
    /[\u0000-\u001f\u007f]/.test(path) ||
    path.includes("\\")
  ) {
    return fallback
  }
  // Hanya path relatif lokal: /segmen/aman?x=1#y
  if (!/^\/[A-Za-z0-9\-._~!$&'()*+,;=:@/%?]*$/.test(path)) return fallback
  return path
}

export async function requireUser(next = "/akun") {
  const session = await getSession()
  if (!session.user || !session.supabase) redirect(`/masuk?next=${encodeURIComponent(next)}`)
  if (!session.user.email_confirmed_at) {
    await session.supabase.auth.signOut()
    redirect(`/masuk?next=${encodeURIComponent(next)}&error=${encodeURIComponent("Verifikasi email dulu sebelum melanjutkan. Cek kotak masuk Anda.")}`)
  }
  return { ...session, user: session.user, supabase: session.supabase }
}

export async function requirePlatform(adminOnly = false) {
  const session = await requireUser("/admin")
  const role = session.ctx?.platform_role
  if (!role || (adminOnly && role !== "platform_admin")) redirect("/")
  return session
}

export async function requireOperator() {
  const session = await requireUser("/operator")
  const memberships = session.ctx?.memberships ?? []
  const jar = await cookies()
  const requested = jar.get("bt_operator")?.value
  const fromMember = memberships.find((item) => item.operator_id === requested) ?? memberships[0]
  const asPlatformAdmin = session.ctx?.platform_role === "platform_admin"
  const operatorId = fromMember?.operator_id ?? (asPlatformAdmin ? requested : undefined)
  if (!operatorId) redirect("/daftar/mitra")
  const membership = memberships.find((item) => item.operator_id === operatorId) ?? null
  return { ...session, operatorId, membership, asPlatform: asPlatformAdmin && !membership }
}

export function can(membership: Membership | null, permission: string, asPlatform: boolean) {
  if (asPlatform) return true
  if (!membership) return false
  if (membership.role === "operator_owner") return true
  return Boolean(membership.permissions?.[permission])
}
