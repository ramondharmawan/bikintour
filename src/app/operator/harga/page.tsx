import { Flash } from "@/components/flash"
import { FareForm } from "@/components/catalog-forms"
import { rupiah } from "@/lib/format"
import { requireOperator } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function FaresPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, operatorId } = await requireOperator()
  const [{ data: fares }, { data: routes }, { data: rules }] = await Promise.all([
    supabase.from("fare_rules").select("id, adult_price_idr, child_price_idr, infant_price_idr, valid_from, routes(name)").eq("operator_id", operatorId).order("valid_from", { ascending: false }),
    supabase.from("routes").select("id, name").eq("operator_id", operatorId),
    supabase.from("commission_rules").select("commission_bps, service_fee_bps, service_fee_flat_idr, operator_id").order("valid_from", { ascending: false }).limit(5),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Harga</h1>
      <Flash error={query.error} ok={query.ok} />
      <p className="text-sm text-muted-foreground">Yang Anda isi adalah harga jual dasar. Komisi dipotong dari dasar itu. Perubahan ini tidak mengubah pesanan yang sudah terkunci.</p>
      {(rules ?? []).map((rule, index) => (
        <p key={index} className="text-sm">Aturan {rule.operator_id ? "khusus" : "bawaan platform"}: komisi {rule.commission_bps / 100}%, biaya layanan {rule.service_fee_bps / 100}% + {rupiah(rule.service_fee_flat_idr)}.</p>
      ))}
      <FareForm operatorId={operatorId} back="/operator/harga" routes={routes ?? []} />
      {(fares ?? []).map((fare) => {
        const route = Array.isArray(fare.routes) ? fare.routes[0] : fare.routes
        return <p key={fare.id} className="rounded-xl border bg-card p-3 text-sm">{route?.name} sejak {fare.valid_from}: dewasa {rupiah(fare.adult_price_idr)}, anak {rupiah(fare.child_price_idr)}, bayi {rupiah(fare.infant_price_idr)}</p>
      })}
    </div>
  )
}
