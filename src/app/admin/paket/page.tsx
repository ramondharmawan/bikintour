import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { requirePlatform } from "@/lib/session"
import { savePackage } from "@/server/admin-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function AdminPackages({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const [{ data: operators }, { data: packages }] = await Promise.all([
    supabase.from("operators").select("id, brand_name").order("brand_name"),
    supabase.from("tour_packages").select("id, title, is_published, price_idr").order("title"),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Paket dan konten</h1>
      <Flash error={query.error} ok={query.ok} />
      <form action={savePackage} className="grid gap-2 rounded-2xl border bg-card p-4">
        <CsrfField />
        <select name="operator_id" className="h-10 rounded-md border bg-background px-2">
          <option value="">Paket platform, tanpa operator</option>
          {(operators ?? []).map((operator) => <option key={operator.id} value={operator.id}>{operator.brand_name}</option>)}
        </select>
        <Input name="title" placeholder="Judul" required />
        <Input name="summary" placeholder="Ringkas" required />
        <Textarea name="description" placeholder="Isi" required />
        <Input name="price_idr" type="number" min={0} required />
        <Input name="duration_label" placeholder="Durasi" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_published" defaultChecked /> Tayang di situs</label>
        <Button type="submit" className="w-max">Simpan paket</Button>
      </form>
      {(packages ?? []).map((item) => <p key={item.id} className="text-sm">{item.title} · {item.is_published ? "tayang" : "draf"}</p>)}
    </div>
  )
}
