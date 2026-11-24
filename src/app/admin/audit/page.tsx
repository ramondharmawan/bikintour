import { whenWita } from "@/lib/format"
import { requirePlatform } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function AuditPage() {
  const { supabase } = await requirePlatform(true)
  const { data } = await supabase.from("audit_logs").select("id, created_at, actor_role, action, entity_type, operator_id").order("created_at", { ascending: false }).limit(80)
  return (
    <div className="space-y-2">
      <h1 className="font-display text-3xl">Audit</h1>
      <p className="text-sm text-muted-foreground">Aktor yang tercatat adalah akun yang benar-benar masuk, termasuk saat admin membuka dashboard operator.</p>
      {(data ?? []).length === 0 ? <p className="text-sm">Belum ada jejak.</p> : null}
      {(data ?? []).map((row) => (
        <p key={row.id} className="text-sm">{whenWita(row.created_at)} · {row.actor_role ?? "sistem"} · {row.action} {row.entity_type}</p>
      ))}
    </div>
  )
}
