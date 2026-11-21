import { rupiah } from "@/lib/format"
import { requireOperator } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function OperatorHome() {
  const { supabase, operatorId } = await requireOperator()
  const [{ data: operator }, { count: boats }, { count: trips }, { data: items }] = await Promise.all([
    supabase.from("operators").select("brand_name, status, status_reason").eq("id", operatorId).maybeSingle(),
    supabase.from("boats").select("id", { count: "exact", head: true }).eq("operator_id", operatorId),
    supabase.from("departures").select("id", { count: "exact", head: true }).eq("operator_id", operatorId).eq("status", "published"),
    supabase.from("booking_items").select("base_price_idr, commission_idr, operator_payable_idr, ticket_status").eq("operator_id", operatorId),
  ])
  const sales = (items ?? []).reduce((sum, item) => sum + item.base_price_idr, 0)
  const commission = (items ?? []).reduce((sum, item) => sum + item.commission_idr, 0)
  const payable = (items ?? []).filter((item) => ["issued", "checked_in", "no_show"].includes(item.ticket_status)).reduce((sum, item) => sum + item.operator_payable_idr, 0)
  return (
    <div className="space-y-3">
      <h1 className="font-display text-4xl">{operator?.brand_name ?? "Operator"}</h1>
      {operator?.status !== "approved" ? <p className="rounded-xl border bg-card p-3 text-sm">Status {operator?.status}. Alasan: {operator?.status_reason || "—"}. Keberangkatan baru belum dapat diterbitkan.</p> : null}
      <div className="grid gap-3 md:grid-cols-3">
        <Stat label="Boat" value={String(boats ?? 0)} />
        <Stat label="Jadwal terbit" value={String(trips ?? 0)} />
        <Stat label="Penjualan dasar" value={rupiah(sales)} />
        <Stat label="Komisi platform" value={rupiah(commission)} />
        <Stat label="Hak operator belum tentu cair" value={rupiah(payable)} />
      </div>
      <p className="text-sm text-muted-foreground">Penjualan dasar, komisi, dan hak pembayaran ditampilkan terpisah. Angka lunas ke operator hanya ada di settlement yang sudah ditandai admin.</p>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border bg-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="text-2xl font-medium">{value}</p></div>
}
