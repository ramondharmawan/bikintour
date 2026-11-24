import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { label, whenWita } from "@/lib/format"
import { requireOperator } from "@/lib/session"
import { submitChange } from "@/server/fleet-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function ChangesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, operatorId } = await requireOperator()
  const [{ data: trips }, { data: boats }, { data: requests }] = await Promise.all([
    supabase.from("departures").select("id, depart_at").eq("operator_id", operatorId).order("depart_at"),
    supabase.from("boats").select("id, name").eq("operator_id", operatorId),
    supabase.from("departure_change_requests").select("id, request_type, status, reason, impact_summary, review_note").eq("operator_id", operatorId).order("created_at", { ascending: false }),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Perubahan dan pembatalan</h1>
      <p className="text-sm text-muted-foreground">Jadwal yang sudah dipesan tidak diubah diam-diam. Ajukan di sini agar admin melihat dampaknya dan pelanggan mendapat notifikasi.</p>
      <Flash error={query.error} ok={query.ok} />
      <form action={submitChange} className="grid gap-3 rounded-2xl border bg-card p-4">
        <CsrfField />
        <select name="departure_id" required className="h-10 rounded-md border bg-background px-2">
          {(trips ?? []).map((trip) => <option key={trip.id} value={trip.id}>{whenWita(trip.depart_at)}</option>)}
        </select>
        <select name="request_type" className="h-10 rounded-md border bg-background px-2">
          <option value="schedule_change">Ubah jadwal</option>
          <option value="departure_cancel">Batalkan keberangkatan</option>
        </select>
        <Input name="proposed_depart_at" type="datetime-local" aria-label="Berangkat baru WITA" />
        <Input name="proposed_arrive_at" type="datetime-local" aria-label="Tiba baru WITA" />
        <select name="proposed_boat_id" className="h-10 rounded-md border bg-background px-2">
          <option value="">Boat tetap</option>
          {(boats ?? []).map((boat) => <option key={boat.id} value={boat.id}>{boat.name}</option>)}
        </select>
        <Textarea name="reason" required placeholder="Alasan" />
        <Button type="submit" className="w-max">Ajukan</Button>
      </form>
      {(requests ?? []).map((request) => (
        <article key={request.id} className="rounded-xl border bg-card p-3 text-sm">
          <p className="font-medium">{label(request.request_type)} · {label(request.status)}</p>
          <p>{request.reason}</p>
          <p className="text-muted-foreground">{JSON.stringify(request.impact_summary)}</p>
          {request.review_note ? <p>Catatan admin: {request.review_note}</p> : null}
        </article>
      ))}
    </div>
  )
}
