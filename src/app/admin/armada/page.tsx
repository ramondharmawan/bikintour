import { Flash } from "@/components/flash"
import { BoatForm } from "@/components/catalog-forms"
import { requirePlatform } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function AdminBoats({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const [{ data: operators }, { data: boats }] = await Promise.all([
    supabase.from("operators").select("id, brand_name").order("brand_name"),
    supabase.from("boats").select("id, name, passenger_capacity, operator_id, operators(brand_name)").order("name"),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Boat atas nama operator</h1>
      <Flash error={query.error} ok={query.ok} />
      <BoatForm back="/admin/armada" operators={operators ?? []} operatorId={operators?.[0]?.id} />
      {(boats ?? []).map((boat) => {
        const operator = Array.isArray(boat.operators) ? boat.operators[0] : boat.operators
        return <p key={boat.id} className="text-sm">{operator?.brand_name} · {boat.name} · {boat.passenger_capacity} kursi</p>
      })}
    </div>
  )
}
