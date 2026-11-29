import { PendingLink as Link } from "@/components/pending-link"
import { notFound } from "next/navigation"
import { BookingTripType } from "@/components/booking-trip-type"
import { Flash } from "@/components/flash"
import { PassengerFields } from "@/components/passenger-fields"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { rupiah, whenWita } from "@/lib/format"
import { getSession } from "@/lib/session"
import { t } from "@/i18n/dictionaries"
import { getI18n } from "@/i18n/get-locale"
import { PublicReviews } from "@/components/public-reviews"
import { placeBooking } from "@/server/booking-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function DeparturePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const query = await searchParams
  const { dict } = await getI18n()
  const s = dict.schedule
  const adults = Number(query.dewasa || 1)
  const children = Number(query.anak || 0)
  const infants = Number(query.bayi || 0)
  const jenis = query.jenis === "pp" || query.pulang ? "pp" : "sj"
  const { supabase, user } = await getSession()
  if (!supabase) notFound()
  const { data: trip } = await supabase.from("public_departures").select("*").eq("id", id).maybeSingle()
  if (!trip) notFound()
  const quote = await supabase.rpc("quote_departure", {
    p_departure: id,
    p_adults: adults,
    p_children: children,
    p_infants: infants,
  })
  const { data: returns } = await supabase
    .from("public_departures")
    .select("id, depart_at, brand_name, boat_name, adult_price_idr, origin_city, destination_city")
    .eq("origin_city", trip.destination_city)
    .eq("destination_city", trip.origin_city)
    .gt("depart_at", trip.depart_at)
    .order("depart_at")
    .limit(16)

  const selectedReturnId = jenis === "pp" ? query.pulang || "" : ""
  const returnQuote =
    selectedReturnId
      ? await supabase.rpc("quote_departure", {
          p_departure: selectedReturnId,
          p_adults: adults,
          p_children: children,
          p_infants: infants,
        })
      : null

  const price = quote.data as {
    subtotal_idr: number
    service_fee_idr: number
    total_idr: number
    adult_price_idr: number
    child_price_idr: number
    infant_price_idr: number
    infant_policy: string
    cancel_policy: string
    reschedule_policy: string
    remaining: number
  } | null
  const returnPrice = (returnQuote?.data ?? null) as typeof price
  const selectedReturn = (returns ?? []).find((item) => item.id === selectedReturnId) ?? null
  const total = (price?.total_idr ?? 0) + (returnPrice?.total_idr ?? 0)
  const loginNext = `/jadwal/${id}?${new URLSearchParams({
    dewasa: String(adults),
    anak: String(children),
    bayi: String(infants),
    jenis,
    ...(selectedReturnId ? { pulang: selectedReturnId } : {}),
  }).toString()}`

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-[1.1fr_0.9fr]">
      <article className="space-y-4">
        <p className="text-sm text-muted-foreground">{trip.brand_name}</p>
        <h1 className="font-display text-4xl">
          {trip.origin_name} → {trip.destination_name}
        </h1>
        <p>
          {whenWita(trip.depart_at)} berangkat · tiba {whenWita(trip.arrive_at)}
        </p>
        <p className="text-sm">
          Boat {trip.boat_name}, kapasitas {trip.passenger_capacity}. Sisa kuota jual {trip.seats_left}. Batas pesan{" "}
          {whenWita(trip.booking_cutoff_at)}.
        </p>
        <p className="text-sm text-muted-foreground">{trip.boat_description}</p>
        {selectedReturn ? (
          <div className="rounded-2xl border border-sea/20 bg-card p-4 text-sm">
            <p className="font-medium">{s.returnLabel}</p>
            <p className="mt-1">
              {selectedReturn.origin_city} → {selectedReturn.destination_city}
            </p>
            <p className="text-muted-foreground">
              {selectedReturn.brand_name} · {selectedReturn.boat_name} · {whenWita(selectedReturn.depart_at)}
            </p>
          </div>
        ) : null}
        <div className="rounded-2xl border bg-card p-4 text-sm">
          <p className="font-medium">{s.facilities}</p>
          <p>{(trip.facilities ?? []).join(", ") || s.notFilled}</p>
          <p className="mt-3 font-medium">{s.baggage}</p>
          <p>{trip.baggage_policy}</p>
          <p className="mt-3 font-medium">{s.safety}</p>
          <p>{trip.safety_info}</p>
          <p className="mt-3 text-muted-foreground">
            {s.notVerified}
          </p>
        </div>
        <PublicReviews operatorId={trip.operator_id} />
      </article>
      <aside className="space-y-4 rounded-2xl border bg-card p-4">
        <h2 className="font-display text-2xl">{s.payTitle}</h2>
        <BookingTripType
          departureId={id}
          adults={adults}
          childCount={children}
          infants={infants}
          initialJenis={jenis}
          initialReturnId={selectedReturnId}
          returns={returns ?? []}
          labels={{
            purchaseType: s.purchaseType,
            oneWay: s.oneWay,
            roundTrip: s.roundTrip,
            adult: s.adult,
            child: s.child,
            infant: s.infant,
            recalculate: s.recalculate,
            returnTicket: s.returnTicket,
            noReturnAfter: s.noReturnAfter,
            returnNote: s.returnNote,
            pickReturn: s.pickReturn,
          }}
        />
        <Flash error={quote.error?.message || returnQuote?.error?.message || query.error} ok={query.ok} />
        {price ? (
          <div className="space-y-1 text-sm">
            <p>
              Dewasa {rupiah(price.adult_price_idr)} · anak {rupiah(price.child_price_idr)} · bayi{" "}
              {rupiah(price.infant_price_idr)}
            </p>
            <p>{t(s.baseOutbound, { price: rupiah(price.subtotal_idr) })}</p>
            <p>{t(s.feeOutbound, { price: rupiah(price.service_fee_idr) })}</p>
            {returnPrice ? (
              <>
                <p>{t(s.baseReturn, { price: rupiah(returnPrice.subtotal_idr) })}</p>
                <p>{t(s.feeReturn, { price: rupiah(returnPrice.service_fee_idr) })}</p>
              </>
            ) : jenis === "pp" ? (
              <p className="text-muted-foreground">{s.pickReturnFirst}</p>
            ) : null}
            <p className="text-lg font-medium">{t(s.total, { price: rupiah(total) })}</p>
            <p className="text-muted-foreground">
              {t(s.commissionNote, { remaining: price.remaining })}
            </p>
            <p className="text-muted-foreground">{price.infant_policy}</p>
            <p className="text-muted-foreground">{price.cancel_policy}</p>
            <p className="text-muted-foreground">{price.reschedule_policy}</p>
          </div>
        ) : null}
        {user && price && (jenis === "sj" || returnPrice) ? (
          <form action={placeBooking} className="space-y-3 border-t pt-3">
        <CsrfField />
            <input type="hidden" name="departure_id" value={id} />
            <input type="hidden" name="return_departure" value={returnPrice ? selectedReturnId : ""} />
            <input type="hidden" name="expected_total" value={String(total)} />
            <PassengerFields initial={Math.max(adults + children + infants, 1)} />
            <Label htmlFor="contact_name">{s.contactName}</Label>
            <Input id="contact_name" name="contact_name" required defaultValue={user.user_metadata?.full_name ?? ""} />
            <Label htmlFor="contact_email">{s.contactEmail}</Label>
            <Input id="contact_email" name="contact_email" type="email" required defaultValue={user.email ?? ""} />
            <Label htmlFor="contact_phone">{s.contactPhone}</Label>
            <Input id="contact_phone" name="contact_phone" required defaultValue={user.user_metadata?.phone ?? ""} />
            <Button type="submit" className="w-full bg-coral text-white hover:bg-coral/90">
              {jenis === "pp" ? s.lockRound : s.lockOrder}
            </Button>
          </form>
        ) : user && jenis === "pp" && !returnPrice ? (
          <p className="border-t pt-3 text-sm text-muted-foreground">{s.needReturnBeforeLock}</p>
        ) : (
          <Button asChild className="w-full">
            <Link href={`/masuk?next=${encodeURIComponent(loginNext)}`}>{s.loginToBook}</Link>
          </Button>
        )}
      </aside>
    </div>
  )
}
