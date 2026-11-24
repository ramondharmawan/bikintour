import { Flash } from "@/components/flash"
import { RouteForm } from "@/components/catalog-forms"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { requireOperator } from "@/lib/session"
import { requestPort } from "@/server/fleet-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function RoutesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, operatorId } = await requireOperator()
  const [{ data: routes }, { data: ports }] = await Promise.all([
    supabase.from("routes").select("id, name, is_active, origin:ports!origin_port_id(name, city), destination:ports!destination_port_id(name, city)").eq("operator_id", operatorId),
    supabase.from("ports").select("id, name, city").eq("is_active", true).order("name"),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Rute</h1>
      <Flash error={query.error} ok={query.ok} />
      <RouteForm operatorId={operatorId} back="/operator/rute" ports={ports ?? []} />
      {(routes ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Belum ada rute. Pilih pelabuhan master atau ajukan yang baru.</p> : null}
      {(routes ?? []).map((route) => (
        <p key={route.id} className="rounded-xl border bg-card p-3 text-sm">{route.name} · {route.is_active ? "aktif" : "nonaktif"}</p>
      ))}
      <form action={requestPort} className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-2">
        <CsrfField />
        <input type="hidden" name="operator_id" value={operatorId} />
        <Input name="name" placeholder="Nama pelabuhan baru" required />
        <Input name="city" placeholder="Kota" required />
        <Input name="province" placeholder="Provinsi" />
        <Input name="note" placeholder="Catatan" />
        <Button type="submit" variant="outline">Ajukan pelabuhan</Button>
      </form>
    </div>
  )
}
