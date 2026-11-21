import Link from "next/link"
import { brand, pricingModel } from "@/lib/brand"
import { rupiah, whenWita } from "@/lib/format"
import { createClient } from "@/lib/supabase/server"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

export const dynamic = "force-dynamic"

export default async function HomePage() {
  let trips: Array<{
    id: string
    depart_at: string
    origin_city: string
    destination_city: string
    brand_name: string
    boat_name: string
    adult_price_idr: number | null
    seats_left: number
  }> | null = null
  let packages: Array<{
    slug: string
    title: string
    summary: string | null
    price_idr: number
    duration_label: string | null
  }> | null = null
  let cities: string[] = []
  try {
    const supabase = await createClient()
    const [{ data: tripRows }, { data: packageRows }, { data: ports }] = await Promise.all([
      supabase.from("public_departures").select("id, depart_at, origin_city, destination_city, brand_name, boat_name, adult_price_idr, seats_left").gte("depart_at", new Date().toISOString()).order("depart_at").limit(4),
      supabase.from("tour_packages").select("slug, title, summary, price_idr, duration_label").eq("is_published", true).limit(3),
      supabase.from("ports").select("city").eq("is_active", true).order("city"),
    ])
    trips = tripRows
    packages = packageRows
    cities = [...new Set((ports ?? []).map((port) => port.city))]
  } catch {
    trips = []
    packages = []
  }

  return (
    <div>
      <section className="bg-sea text-primary-foreground">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 md:grid-cols-[1.2fr_0.8fr] md:items-end">
          <div>
            <p className="text-sm uppercase tracking-[0.18em] text-primary-foreground/70">Makassar · Bali · Indonesia timur</p>
            <h1 className="mt-3 font-display text-5xl leading-[0.95] md:text-7xl">Naik boat tanpa menebak harga di dermaga.</h1>
            <p className="mt-4 max-w-xl text-primary-foreground/80">{brand.description}</p>
          </div>
          <Card className="p-4 text-foreground">
            <form action="/jadwal" className="grid gap-3">
              <fieldset className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                  <input type="radio" name="jenis" value="sj" defaultChecked />
                  Sekali jalan
                </label>
                <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                  <input type="radio" name="jenis" value="pp" />
                  Pulang-pergi
                </label>
              </fieldset>
              <label className="text-sm">Dari
                <select name="asal" className="mt-1 h-10 w-full rounded-md border bg-background px-2">
                  <option value="">Semua kota</option>
                  {cities.map((city) => <option key={city}>{city}</option>)}
                </select>
              </label>
              <label className="text-sm">Ke
                <select name="tujuan" className="mt-1 h-10 w-full rounded-md border bg-background px-2">
                  <option value="">Semua kota</option>
                  {cities.map((city) => <option key={city}>{city}</option>)}
                </select>
              </label>
              <label className="text-sm">Tanggal pergi
                <input type="date" name="tanggal" className="mt-1 h-10 w-full rounded-md border bg-background px-2" />
              </label>
              <label className="text-sm">Tanggal pulang
                <input type="date" name="tanggal_pulang" className="mt-1 h-10 w-full rounded-md border bg-background px-2" />
              </label>
              <Button type="submit" className="bg-coral text-white hover:bg-coral/90">Lihat keberangkatan</Button>
            </form>
          </Card>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="flex items-end justify-between gap-4">
          <h2 className="font-display text-3xl">Berangkat berikutnya</h2>
          <Link href="/jadwal" className="text-sm underline">Semua jadwal</Link>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {(trips ?? []).length === 0 ? <p className="text-muted-foreground">Belum ada keberangkatan terbit. Admin atau operator approved dapat menambahkannya.</p> : null}
          {(trips ?? []).map((trip) => (
            <Link key={trip.id} href={`/jadwal/${trip.id}`} className="rounded-2xl border bg-card p-4 hover:border-sea">
              <p className="text-sm text-muted-foreground">{trip.brand_name} · {trip.boat_name}</p>
              <p className="mt-1 font-display text-2xl">{trip.origin_city} → {trip.destination_city}</p>
              <p className="mt-2 text-sm">{whenWita(trip.depart_at)} · sisa {trip.seats_left} kursi</p>
              <p className="mt-2 font-medium">Dewasa mulai {rupiah(trip.adult_price_idr)}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-4 md:grid-cols-3">
        {[
          ["1", "Pilih keberangkatan", "Kuota dikunci saat pesanan dibuat, jadi dua orang tidak bisa mengambil kursi terakhir bersamaan."],
          ["2", "Lihat rincian bayar", "Harga dasar operator dan biaya layanan platform ditampilkan terpisah sebelum Anda mengunci pesanan."],
          ["3", "Tiket untuk dermaga", "Setelah pembayaran tercatat, tiap penumpang mendapat kode tiket. Operator menandai check-in sekali."],
        ].map(([step, title, body]) => (
          <Card key={step} className="p-4">
            <p className="font-display text-4xl text-coral">{step}</p>
            <h3 className="mt-2 text-lg font-medium">{title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
          </Card>
        ))}
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10">
        <h2 className="font-display text-3xl">Cara uang dihitung</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <Card className="p-4 text-sm"><p className="font-medium">Harga dasar</p><p className="mt-1 text-muted-foreground">{pricingModel.commission}</p></Card>
          <Card className="p-4 text-sm"><p className="font-medium">Biaya layanan</p><p className="mt-1 text-muted-foreground">{pricingModel.serviceFee}</p></Card>
          <Card className="p-4 text-sm"><p className="font-medium">Hak operator</p><p className="mt-1 text-muted-foreground">{pricingModel.payable} {pricingModel.payout}</p></Card>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-3xl">Paket tour</h2>
          <Link href="/paket/ai" className="text-sm underline">
            Buat paket AI
          </Link>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {(packages ?? []).map((item) => (
            <Link key={item.slug} href={`/paket/${item.slug}`} className="rounded-2xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{item.duration_label}</p>
              <h3 className="font-display text-2xl">{item.title}</h3>
              <p className="mt-2 text-sm">{item.summary}</p>
              <p className="mt-3 font-medium">{rupiah(item.price_idr)}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}
