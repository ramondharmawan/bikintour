import { Flash } from "@/components/flash"
import { BoatForm } from "@/components/catalog-forms"
import { requireOperator } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function BoatsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, operatorId } = await requireOperator()
  const { data } = await supabase.from("boats").select("id, name, passenger_capacity, is_active, facilities").eq("operator_id", operatorId).order("name")
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Boat</h1>
      <Flash error={query.error} ok={query.ok} />
      <BoatForm operatorId={operatorId} back="/operator/boat" />
      {(data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Belum ada boat.</p> : null}
      {(data ?? []).map((boat) => (
        <p key={boat.id} className="rounded-xl border bg-card p-3 text-sm">{boat.name} · {boat.passenger_capacity} kursi · {boat.is_active ? "aktif" : "nonaktif"} · {(boat.facilities ?? []).join(", ")}</p>
      ))}
    </div>
  )
}
