import { Flash } from "@/components/flash"
import { DepartureForm } from "@/components/catalog-forms"
import { label, whenWita } from "@/lib/format"
import { requirePlatform } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function AdminDepartures({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const [{ data: operators }, { data: boats }, { data: routes }, { data: trips }] = await Promise.all([
    supabase.from("operators").select("id, brand_name").order("brand_name"),
    supabase.from("boats").select("id, name, operator_id, passenger_capacity").eq("is_active", true),
    supabase.from("routes").select("id, name, operator_id").eq("is_active", true),
    supabase.from("departures").select("id, depart_at, status, seats_sold, sell_quota, operators(brand_name)").order("depart_at").limit(40),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Jadwal</h1>
      <Flash error={query.error} ok={query.ok} />
      <DepartureForm back="/admin/jadwal" boats={boats ?? []} routes={routes ?? []} operators={operators ?? []} operatorId={operators?.[0]?.id} />
      {(trips ?? []).map((trip) => {
        const operator = Array.isArray(trip.operators) ? trip.operators[0] : trip.operators
        return <p key={trip.id} className="text-sm">{operator?.brand_name} · {whenWita(trip.depart_at)} · {label(trip.status)} · {trip.seats_sold}/{trip.sell_quota}</p>
      })}
    </div>
  )
}
