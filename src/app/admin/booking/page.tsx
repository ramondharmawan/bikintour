import { Flash } from "@/components/flash"
import { ManualBookingForm } from "@/components/catalog-forms"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { label, rupiah, whenWita } from "@/lib/format"
import { requirePlatform } from "@/lib/session"
import { refundItem } from "@/server/booking-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function AdminBookings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform(true)
  const { data: trips } = await supabase.from("departures").select("id, depart_at, operators(brand_name)").eq("status", "published").order("depart_at").limit(30)
  const { data: items } = await supabase.from("booking_items").select("id, passenger_name, ticket_code, ticket_status, operator_brand, base_price_idr, refund_required").order("created_at", { ascending: false }).limit(30)
  const departures = (trips ?? []).map((trip) => {
    const operator = Array.isArray(trip.operators) ? trip.operators[0] : trip.operators
    return { id: trip.id, label: `${operator?.brand_name ?? ""} · ${whenWita(trip.depart_at)}` }
  })
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Booking manual</h1>
      <Flash error={query.error} ok={query.ok} />
      {departures.length === 0 ? <p>Tidak ada keberangkatan terbit.</p> : <ManualBookingForm departures={departures} />}
      {(items ?? []).map((item) => (
        <form key={item.id} action={refundItem} className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm">
        <CsrfField />
          <input type="hidden" name="item_id" value={item.id} />
          <input type="hidden" name="back" value="/admin/booking" />
          <p>{item.operator_brand} · {item.passenger_name} · {item.ticket_code} · {label(item.ticket_status)} · {rupiah(item.base_price_idr)}{item.refund_required ? " · perlu refund" : ""}</p>
          <Input name="reason" placeholder="Alasan refund" />
          <Button type="submit" variant="outline">Refund</Button>
        </form>
      ))}
    </div>
  )
}
