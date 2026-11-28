import { PendingLink as Link } from "@/components/pending-link"
import { Flash } from "@/components/flash"
import { DepartureForm } from "@/components/catalog-forms"
import { label, whenWita } from "@/lib/format"
import { requireOperator } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function DeparturesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, operatorId } = await requireOperator()
  const [{ data: trips }, { data: boats }, { data: routes }] = await Promise.all([
    supabase.from("departures").select("id, depart_at, arrive_at, status, sell_quota, seats_sold, capacity").eq("operator_id", operatorId).order("depart_at"),
    supabase.from("boats").select("id, name, operator_id, passenger_capacity").eq("operator_id", operatorId).eq("is_active", true),
    supabase.from("routes").select("id, name, operator_id").eq("operator_id", operatorId).eq("is_active", true),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Jadwal</h1>
      <Flash error={query.error} ok={query.ok} />
      <DepartureForm operatorId={operatorId} back="/operator/jadwal" boats={boats ?? []} routes={routes ?? []} />
      {(trips ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Belum ada jadwal. Operator yang belum disetujui tidak dapat menerbitkan.</p> : null}
      {(trips ?? []).map((trip) => (
        <div key={trip.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3 text-sm">
          <p>{whenWita(trip.depart_at)} → {whenWita(trip.arrive_at)} · {label(trip.status)} · terjual {trip.seats_sold}/{trip.sell_quota} dari kapasitas {trip.capacity}</p>
          <Link className="underline" href={`/operator/manifest/${trip.id}`}>Manifest</Link>
        </div>
      ))}
    </div>
  )
}
