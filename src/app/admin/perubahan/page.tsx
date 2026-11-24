import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { label } from "@/lib/format"
import { requirePlatform } from "@/lib/session"
import { reviewChange } from "@/server/admin-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function AdminChanges({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform(true)
  const { data } = await supabase.from("departure_change_requests").select("id, request_type, status, reason, impact_summary, operator_id").order("created_at", { ascending: false }).limit(30)
  return (
    <div className="space-y-3">
      <h1 className="font-display text-3xl">Perubahan jadwal</h1>
      <Flash error={query.error} ok={query.ok} />
      {(data ?? []).length === 0 ? <p className="text-sm">Tidak ada pengajuan.</p> : null}
      {(data ?? []).map((request) => (
        <form key={request.id} action={reviewChange} className="space-y-2 rounded-xl border bg-card p-3 text-sm">
        <CsrfField />
          <input type="hidden" name="id" value={request.id} />
          <p className="font-medium">{label(request.request_type)} · {label(request.status)}</p>
          <p>{request.reason}</p>
          <p className="text-muted-foreground">{JSON.stringify(request.impact_summary)}</p>
          {request.status === "pending" ? (
            <div className="flex flex-wrap gap-2">
              <Input name="note" placeholder="Catatan untuk pelanggan" />
              <Button name="approve" value="yes" type="submit">Terapkan</Button>
              <Button name="approve" value="no" type="submit" variant="outline">Tolak</Button>
            </div>
          ) : null}
        </form>
      ))}
    </div>
  )
}
