import { Flash } from "@/components/flash"
import { FareForm } from "@/components/catalog-forms"
import { requirePlatform } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function AdminFares({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const [{ data: operators }, { data: routes }] = await Promise.all([
    supabase.from("operators").select("id, brand_name").order("brand_name"),
    supabase.from("routes").select("id, name, operator_id"),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Harga dasar</h1>
      <Flash error={query.error} ok={query.ok} />
      <FareForm back="/admin/harga" routes={routes ?? []} operators={operators ?? []} operatorId={operators?.[0]?.id} />
    </div>
  )
}
