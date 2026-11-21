import { Flash } from "@/components/flash"
import { RouteForm } from "@/components/catalog-forms"
import { requirePlatform } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function AdminRoutes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const [{ data: operators }, { data: ports }, { data: routes }] = await Promise.all([
    supabase.from("operators").select("id, brand_name").order("brand_name"),
    supabase.from("ports").select("id, name, city").eq("is_active", true).order("name"),
    supabase.from("routes").select("id, name, operators(brand_name)").order("name"),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Rute</h1>
      <Flash error={query.error} ok={query.ok} />
      <RouteForm back="/admin/rute" ports={ports ?? []} operators={operators ?? []} operatorId={operators?.[0]?.id} />
      {(routes ?? []).map((route) => {
        const operator = Array.isArray(route.operators) ? route.operators[0] : route.operators
        return <p key={route.id} className="text-sm">{operator?.brand_name} · {route.name}</p>
      })}
    </div>
  )
}
