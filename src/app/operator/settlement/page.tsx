import { label, rupiah } from "@/lib/format"
import { requireOperator } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function OperatorSettlementPage() {
  const { supabase, operatorId } = await requireOperator()
  const { data } = await supabase.from("settlements").select("id, period_start, period_end, sales_idr, commission_idr, service_fee_idr, adjustment_idr, payable_idr, status, transfer_reference, paid_at").eq("operator_id", operatorId).order("period_start", { ascending: false })
  return (
    <div className="space-y-3">
      <h1 className="font-display text-3xl">Settlement</h1>
      <p className="text-sm text-muted-foreground">Status sudah dibayar hanya muncul setelah admin mencatat referensi transfer. Tidak ada payout otomatis.</p>
      {(data ?? []).length === 0 ? <p className="text-sm">Belum ada settlement untuk operator ini.</p> : null}
      {(data ?? []).map((row) => (
        <article key={row.id} className="rounded-xl border bg-card p-3 text-sm">
          <p className="font-medium">{row.period_start} – {row.period_end} · {label(row.status)}</p>
          <p>Penjualan dasar {rupiah(row.sales_idr)}</p>
          <p>Komisi platform {rupiah(row.commission_idr)}</p>
          <p>Biaya layanan pelanggan, bukan hak Anda {rupiah(row.service_fee_idr)}</p>
          <p>Penyesuaian {rupiah(row.adjustment_idr)}</p>
          <p>Hak pembayaran {rupiah(row.payable_idr)}</p>
          {row.transfer_reference ? <p>Referensi transfer {row.transfer_reference}</p> : <p>Belum ada transfer yang dicatat.</p>}
        </article>
      ))}
    </div>
  )
}
