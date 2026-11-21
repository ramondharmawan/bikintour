import { label, rupiah, whenWita } from "@/lib/format"
import { requireOperator } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function OrdersPage() {
  const { supabase, operatorId } = await requireOperator()
  const { data } = await supabase
    .from("booking_items")
    .select("id, passenger_name, passenger_type, ticket_code, ticket_status, base_price_idr, commission_idr, operator_payable_idr, departures(depart_at)")
    .eq("operator_id", operatorId)
    .order("created_at", { ascending: false })
  return (
    <div className="space-y-3">
      <h1 className="font-display text-3xl">Pesanan milik Anda</h1>
      <p className="text-sm text-muted-foreground">Hanya penumpang pada perjalanan operator ini. Pembayaran pelanggan dan perjalanan operator lain tidak ditampilkan.</p>
      {(data ?? []).length === 0 ? <p className="text-sm">Belum ada item pesanan.</p> : null}
      {(data ?? []).map((item) => {
        const departure = Array.isArray(item.departures) ? item.departures[0] : item.departures
        return (
          <article key={item.id} className="rounded-xl border bg-card p-3 text-sm">
            <p className="font-medium">{item.passenger_name} · {label(item.passenger_type)} · {item.ticket_code}</p>
            <p>{whenWita(departure?.depart_at)} · {label(item.ticket_status)}</p>
            <p>Dasar {rupiah(item.base_price_idr)} · komisi {rupiah(item.commission_idr)} · hak operator {rupiah(item.operator_payable_idr)}</p>
          </article>
        )
      })}
    </div>
  )
}
