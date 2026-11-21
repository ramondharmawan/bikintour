import Link from "next/link"
import { notFound } from "next/navigation"
import { Flash } from "@/components/flash"
import { PassengerFields } from "@/components/passenger-fields"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { rupiah, whenWita } from "@/lib/format"
import { getSession } from "@/lib/session"
import { placeBooking } from "@/server/actions"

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
  const adults = Number(query.dewasa || 1)
  const children = Number(query.anak || 0)
  const infants = Number(query.bayi || 0)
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
    .select("id, depart_at, brand_name, adult_price_idr, origin_city, destination_city")
    .eq("origin_city", trip.destination_city)
    .eq("destination_city", trip.origin_city)
    .gt("depart_at", trip.depart_at)
    .order("depart_at")
    .limit(8)
  const returnQuote = query.pulang
    ? await supabase.rpc("quote_departure", {
        p_departure: query.pulang,
        p_adults: adults,
        p_children: children,
        p_infants: infants,
      })
    : null

  const price = quote.data as {
    subtotal_idr: number
    service_fee_idr: number
    total_idr: number
    commission_bps: number
    adult_price_idr: number
    child_price_idr: number
    infant_price_idr: number
    infant_policy: string
    cancel_policy: string
    reschedule_policy: string
    remaining: number
  } | null
  const returnPrice = (returnQuote?.data ?? null) as typeof price

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-[1.1fr_0.9fr]">
      <article className="space-y-4">
        <p className="text-sm text-muted-foreground">{trip.brand_name}</p>
        <h1 className="font-display text-4xl">{trip.origin_name} → {trip.destination_name}</h1>
        <p>{whenWita(trip.depart_at)} berangkat · tiba {whenWita(trip.arrive_at)}</p>
        <p className="text-sm">Boat {trip.boat_name}, kapasitas {trip.passenger_capacity}. Sisa kuota jual {trip.seats_left}. Batas pesan {whenWita(trip.booking_cutoff_at)}.</p>
        <p className="text-sm text-muted-foreground">{trip.boat_description}</p>
        <div className="rounded-2xl border bg-card p-4 text-sm">
          <p className="font-medium">Fasilitas</p>
          <p>{(trip.facilities ?? []).join(", ") || "Belum diisi."}</p>
          <p className="mt-3 font-medium">Bagasi</p>
          <p>{trip.baggage_policy}</p>
          <p className="mt-3 font-medium">Keselamatan</p>
          <p>{trip.safety_info}</p>
          <p className="mt-3 text-muted-foreground">Informasi di atas bukan pernyataan bahwa dokumen operasional sudah diverifikasi admin.</p>
        </div>
      </article>
      <aside className="space-y-4 rounded-2xl border bg-card p-4">
        <h2 className="font-display text-2xl">Rincian bayar</h2>
        <form className="grid grid-cols-3 gap-2">
          <label className="text-xs">Dewasa<input className="mt-1 h-9 w-full rounded-md border px-2" type="number" min={1} name="dewasa" defaultValue={adults} /></label>
          <label className="text-xs">Anak<input className="mt-1 h-9 w-full rounded-md border px-2" type="number" min={0} name="anak" defaultValue={children} /></label>
          <label className="text-xs">Bayi<input className="mt-1 h-9 w-full rounded-md border px-2" type="number" min={0} name="bayi" defaultValue={infants} /></label>
          <label className="col-span-3 text-xs">Pulang, boleh beda operator
            <select name="pulang" defaultValue={query.pulang ?? ""} className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm">
              <option value="">Hanya pergi</option>
              {(returns ?? []).map((item) => (
                <option key={item.id} value={item.id}>{whenWita(item.depart_at)} · {item.brand_name}</option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline" className="col-span-3">Hitung ulang</Button>
        </form>
        <Flash error={quote.error?.message || returnQuote?.error?.message || query.error} ok={query.ok} />
        {price ? (
          <div className="space-y-1 text-sm">
            <p>Dewasa {rupiah(price.adult_price_idr)} · anak {rupiah(price.child_price_idr)} · bayi {rupiah(price.infant_price_idr)}</p>
            <p>Harga dasar pergi {rupiah(price.subtotal_idr)}</p>
            <p>Biaya layanan pergi {rupiah(price.service_fee_idr)}</p>
            {returnPrice ? <p>Pulang, harga dasar {rupiah(returnPrice.subtotal_idr)} + biaya layanan {rupiah(returnPrice.service_fee_idr)}</p> : null}
            <p className="text-lg font-medium">Total bayar {rupiah(price.total_idr + (returnPrice?.total_idr ?? 0))}</p>
            <p className="text-muted-foreground">Komisi {price.commission_bps / 100}% dipotong dari harga dasar operator dan tidak ditambahkan lagi ke total Anda. Sisa kursi {price.remaining}.</p>
            <p className="text-muted-foreground">{price.infant_policy}</p>
            <p className="text-muted-foreground">{price.cancel_policy}</p>
            <p className="text-muted-foreground">{price.reschedule_policy}</p>
          </div>
        ) : null}
        {user && price ? (
          <form action={placeBooking} className="space-y-3 border-t pt-3">
            <input type="hidden" name="departure_id" value={id} />
            <input type="hidden" name="return_departure" value={returnPrice ? query.pulang : ""} />
            <input type="hidden" name="expected_total" value={String(price.total_idr + (returnPrice?.total_idr ?? 0))} />
            <PassengerFields initial={Math.max(adults + children + infants, 1)} />
            <Label htmlFor="contact_name">Nama pemesan</Label>
            <Input id="contact_name" name="contact_name" required defaultValue={user.user_metadata?.full_name ?? ""} />
            <Label htmlFor="contact_email">Email</Label>
            <Input id="contact_email" name="contact_email" type="email" required defaultValue={user.email ?? ""} />
            <Label htmlFor="contact_phone">Telepon</Label>
            <Input id="contact_phone" name="contact_phone" required defaultValue={user.user_metadata?.phone ?? ""} />
            <Button type="submit" className="w-full">Kunci pesanan</Button>
          </form>
        ) : (
          <Button asChild className="w-full"><Link href={`/masuk?next=/jadwal/${id}`}>Masuk untuk memesan</Link></Button>
        )}
      </aside>
    </div>
  )
}
