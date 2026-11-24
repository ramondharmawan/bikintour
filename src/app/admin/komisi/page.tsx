import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { requirePlatform } from "@/lib/session"
import { saveCommission } from "@/server/admin-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function CommissionPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const [{ data: operators }, { data: rules }] = await Promise.all([
    supabase.from("operators").select("id, brand_name").order("brand_name"),
    supabase.from("commission_rules").select("id, operator_id, commission_bps, service_fee_bps, service_fee_flat_idr, valid_from, is_active").order("valid_from", { ascending: false }),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Komisi dan biaya layanan</h1>
      <p className="text-sm text-muted-foreground">Basis poin 1000 berarti 10%. Komisi memotong harga dasar. Biaya layanan ditambahkan ke pelanggan. Pesanan lama menyimpan snapshot.</p>
      <Flash error={query.error} ok={query.ok} />
      <form action={saveCommission} className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-2">
        <CsrfField />
        <select name="operator_id" className="h-10 rounded-md border bg-background px-2">
          <option value="">Bawaan semua operator</option>
          {(operators ?? []).map((operator) => <option key={operator.id} value={operator.id}>{operator.brand_name}</option>)}
        </select>
        <Input name="valid_from" type="date" required />
        <Input name="commission_bps" type="number" min={0} max={10000} placeholder="Komisi bps" required />
        <Input name="service_fee_bps" type="number" min={0} max={10000} placeholder="Biaya layanan bps" required />
        <Input name="service_fee_flat_idr" type="number" min={0} placeholder="Biaya tetap rupiah" required />
        <Button type="submit" className="w-max">Simpan aturan</Button>
      </form>
      {(rules ?? []).map((rule) => (
        <p key={rule.id} className="text-sm">{rule.operator_id ?? "bawaan"} · komisi {rule.commission_bps} bps · layanan {rule.service_fee_bps} bps + {rule.service_fee_flat_idr} · sejak {rule.valid_from}</p>
      ))}
    </div>
  )
}
