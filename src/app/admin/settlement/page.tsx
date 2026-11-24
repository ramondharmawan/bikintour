import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { label, rupiah } from "@/lib/format"
import { requirePlatform } from "@/lib/session"
import { buildSettlement, markSettlementPaid } from "@/server/admin-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function AdminSettlement({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform(true)
  const [{ data: operators }, { data: rows }] = await Promise.all([
    supabase.from("operators").select("id, brand_name").order("brand_name"),
    supabase.from("settlements").select("id, operator_id, period_start, period_end, sales_idr, commission_idr, service_fee_idr, adjustment_idr, payable_idr, status, transfer_reference").order("created_at", { ascending: false }),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Settlement manual</h1>
      <p className="text-sm text-muted-foreground">Menyusun settlement tidak mengirim uang. Status sudah dibayar hanya setelah referensi transfer diisi.</p>
      <Flash error={query.error} ok={query.ok} />
      <form action={buildSettlement} className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-4">
        <CsrfField />
        <select name="operator_id" required className="h-10 rounded-md border bg-background px-2">
          {(operators ?? []).map((operator) => <option key={operator.id} value={operator.id}>{operator.brand_name}</option>)}
        </select>
        <Input name="period_start" type="date" required />
        <Input name="period_end" type="date" required />
        <Button type="submit">Susun</Button>
      </form>
      {(rows ?? []).map((row) => (
        <article key={row.id} className="space-y-2 rounded-xl border bg-card p-3 text-sm">
          <p>{row.period_start} – {row.period_end} · {label(row.status)}</p>
          <p>Penjualan dasar {rupiah(row.sales_idr)} · komisi {rupiah(row.commission_idr)} · biaya layanan pelanggan {rupiah(row.service_fee_idr)} · penyesuaian {rupiah(row.adjustment_idr)}</p>
          <p className="font-medium">Hak pembayaran operator {rupiah(row.payable_idr)}</p>
          {row.status !== "paid" ? (
            <form action={markSettlementPaid} className="flex flex-wrap gap-2">
        <CsrfField />
              <input type="hidden" name="id" value={row.id} />
              <Input name="reference" placeholder="Referensi transfer" required />
              <Input name="note" placeholder="Catatan" />
              <Button type="submit">Catat sudah ditransfer</Button>
            </form>
          ) : <p>Referensi {row.transfer_reference}</p>}
        </article>
      ))}
    </div>
  )
}
