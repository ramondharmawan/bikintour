import Link from "next/link"
import { Flash } from "@/components/flash"
import { rupiah, whenWita } from "@/lib/format"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  let data: Array<{
    id: string
    origin_name: string
    destination_name: string
    brand_name: string
    boat_name: string
    depart_at: string
    seats_left: number
    sell_quota: number
    adult_price_idr: number | null
  }> | null = []
  let error: { message: string } | null = null
  let cities: string[] = []
  try {
    const supabase = await createClient()
    await supabase.rpc("expire_unpaid_bookings")
    let request = supabase.from("public_departures").select("*").gte("depart_at", new Date().toISOString()).order("depart_at")
    if (query.asal) request = request.eq("origin_city", query.asal)
    if (query.tujuan) request = request.eq("destination_city", query.tujuan)
    if (query.tanggal) {
      const start = new Date(`${query.tanggal}T00:00:00+08:00`)
      const end = new Date(start.getTime() + 24 * 3600_000)
      request = request.gte("depart_at", start.toISOString()).lt("depart_at", end.toISOString())
    }
    const result = await request.limit(50)
    data = result.data
    error = result.error
    const { data: ports } = await supabase.from("ports").select("city").eq("is_active", true).order("city")
    cities = [...new Set((ports ?? []).map((port) => port.city))]
  } catch (err) {
    error = { message: err instanceof Error ? err.message : "Koneksi data belum siap." }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-8">
      <h1 className="font-display text-4xl">Jadwal boat</h1>
      <Flash error={error?.message} />
      <form className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-4">
        <select name="asal" defaultValue={query.asal ?? ""} className="h-10 rounded-md border bg-background px-2">
          <option value="">Dari</option>
          {cities.map((city) => <option key={city}>{city}</option>)}
        </select>
        <select name="tujuan" defaultValue={query.tujuan ?? ""} className="h-10 rounded-md border bg-background px-2">
          <option value="">Ke</option>
          {cities.map((city) => <option key={city}>{city}</option>)}
        </select>
        <input type="date" name="tanggal" defaultValue={query.tanggal} className="h-10 rounded-md border bg-background px-2" />
        <button className="h-10 rounded-md bg-primary text-primary-foreground">Cari</button>
      </form>
      <div className="space-y-3">
        {(data ?? []).length === 0 ? <p className="text-muted-foreground">Tidak ada keberangkatan untuk filter ini. Coba tanggal lain atau kosongkan kota.</p> : null}
        {(data ?? []).map((trip) => (
          <Link key={trip.id} href={`/jadwal/${trip.id}`} className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-[1.4fr_1fr_auto] md:items-center">
            <div>
              <p className="font-display text-2xl">{trip.origin_name} → {trip.destination_name}</p>
              <p className="text-sm text-muted-foreground">{trip.brand_name} · {trip.boat_name}</p>
            </div>
            <p className="text-sm">{whenWita(trip.depart_at)}<br />Sisa {trip.seats_left} dari {trip.sell_quota}</p>
            <p className="font-medium">{rupiah(trip.adult_price_idr)}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
