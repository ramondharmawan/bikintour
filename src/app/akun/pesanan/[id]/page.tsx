import { notFound } from "next/navigation"
import QRCode from "qrcode"
import { Flash } from "@/components/flash"
import { PaymentPanel } from "@/components/payment-panel"
import { label, rupiah, whenWita } from "@/lib/format"
import { requireUser } from "@/lib/session"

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
        {booking.status === "pending_payment" ? (
          <p className="mt-3 text-muted-foreground">
            Selesaikan pembayaran sebelum {whenWita(new Date(new Date(booking.created_at).getTime() + 30 * 60_000).toISOString())}.
            Tiket dan QR muncul setelah pembayaran diterima.
          </p>
        ) : null}
      </div>
      {booking.status === "pending_payment" || booking.payment_status !== "unpaid" ? (
        <PaymentPanel
          supabase={supabase}
          target="booking"
          id={booking.id}
          due={booking.status === "pending_payment" ? { purpose: "full", amount: booking.total_idr } : null}
        />
      ) : null}
      <div className="space-y-3">
        {await Promise.all((items ?? []).map(async (item) => {
          const qrDataUrl =
            item.ticket_status === "issued" || item.ticket_status === "checked_in"
              ? await QRCode.toDataURL(String(item.ticket_code || "").slice(0, 64), {
                  margin: 1,
                  width: 160,
                  errorCorrectionLevel: "M",
                })
              : ""
          const departure = Array.isArray(item.departures) ? item.departures[0] : item.departures
          const route = departure && (Array.isArray(departure.routes) ? departure.routes[0] : departure.routes)
          return (
            <article key={item.id} className="rounded-2xl border bg-card p-4">
              <p className="font-medium">{item.passenger_name} · {label(item.passenger_type)}</p>
              <p className="text-sm">{item.operator_brand} · {route?.name} · {whenWita(departure?.depart_at)}</p>
              <p className="text-sm">Dasar {rupiah(item.base_price_idr)} + layanan {rupiah(item.service_fee_idr)} = {rupiah(item.customer_charge_idr)}</p>
              <p className="text-sm">Tiket {item.ticket_code} · {label(item.ticket_status)}</p>
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- data URL QR lokal, bukan aset remote
                <img src={qrDataUrl} alt={`QR tiket ${item.ticket_code}`} width={160} height={160} className="mt-2 w-40" />
              ) : (
                <p className="text-xs text-muted-foreground">Kode QR muncul setelah pembayaran tercatat.</p>
              )}
            </article>
          )
        }))}
      </div>
    </div>
  )
}
