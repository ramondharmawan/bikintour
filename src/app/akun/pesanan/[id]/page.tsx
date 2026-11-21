import { notFound } from "next/navigation"
import QRCode from "qrcode"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { label, rupiah, whenWita } from "@/lib/format"
import { requireUser } from "@/lib/session"
import { simulatePayment } from "@/server/actions"

export const dynamic = "force-dynamic"

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const query = await searchParams
  const { supabase, user } = await requireUser(`/akun/pesanan/${id}`)
  const { data: booking } = await supabase.from("bookings").select("*").eq("id", id).maybeSingle()
  if (!booking || (booking.customer_id !== user.id)) notFound()
  const { data: items } = await supabase
    .from("booking_items")
    .select("id, passenger_name, passenger_type, operator_brand, ticket_code, ticket_status, base_price_idr, service_fee_idr, customer_charge_idr, departure_id, departures(depart_at, status, routes(name))")
    .eq("booking_id", id)
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <h1 className="font-display text-4xl">{booking.code}</h1>
      <Flash error={query.error} ok={query.ok} />
      <div className="rounded-2xl border bg-card p-4 text-sm">
        <p>Harga dasar {rupiah(booking.subtotal_idr)}</p>
        <p>Biaya layanan platform {rupiah(booking.service_fee_idr)}</p>
        <p className="text-lg font-medium">Total {rupiah(booking.total_idr)}</p>
        <p>Status pesanan {label(booking.status)} · pembayaran {label(booking.payment_status)}</p>
        {booking.payment_status === "unpaid" ? (
          <form action={simulatePayment} className="mt-3 space-y-2">
            <input type="hidden" name="booking_id" value={booking.id} />
            <p>Simulasi pembayaran platform mencatat pesanan sebagai lunas agar tiket bisa diuji. Ini bukan payment gateway dan tidak mencairkan dana ke operator.</p>
            <Button type="submit">Catat pembayaran simulasi</Button>
          </form>
        ) : null}
      </div>
      <div className="space-y-3">
        {await Promise.all((items ?? []).map(async (item) => {
          const svg = item.ticket_status === "issued" || item.ticket_status === "checked_in"
            ? await QRCode.toString(item.ticket_code, { type: "svg", margin: 1, width: 160 })
            : ""
          const departure = Array.isArray(item.departures) ? item.departures[0] : item.departures
          const route = departure && (Array.isArray(departure.routes) ? departure.routes[0] : departure.routes)
          return (
            <article key={item.id} className="rounded-2xl border bg-card p-4">
              <p className="font-medium">{item.passenger_name} · {label(item.passenger_type)}</p>
              <p className="text-sm">{item.operator_brand} · {route?.name} · {whenWita(departure?.depart_at)}</p>
              <p className="text-sm">Dasar {rupiah(item.base_price_idr)} + layanan {rupiah(item.service_fee_idr)} = {rupiah(item.customer_charge_idr)}</p>
              <p className="text-sm">Tiket {item.ticket_code} · {label(item.ticket_status)}</p>
              {svg ? <div className="mt-2 w-40" dangerouslySetInnerHTML={{ __html: svg }} /> : <p className="text-xs text-muted-foreground">Kode QR muncul setelah pembayaran tercatat.</p>}
            </article>
          )
        }))}
      </div>
    </div>
  )
}
