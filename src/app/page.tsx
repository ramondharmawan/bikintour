import { PendingLink as Link } from "@/components/pending-link"
import { ContentMedia } from "@/components/content-media"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { t } from "@/i18n/dictionaries"
import { getI18n } from "@/i18n/get-locale"
import { rupiah, whenWita } from "@/lib/format"
import { packageReviewScores } from "@/lib/reviews"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

export default async function HomePage() {
  const { dict } = await getI18n()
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
    id: string
    slug: string
    title: string
    summary: string | null
    price_idr: number
    duration_label: string | null
    cover_path: string | null
  }> | null = null
  let packageScores = new Map<string, { average: string; count: number; stars: string }>()
  let cities: string[] = []
  try {
    const supabase = await createClient()
    const [{ data: tripRows }, { data: packageRows }, { data: ports }] = await Promise.all([
      supabase
        .from("public_departures")
        .select("id, depart_at, origin_city, destination_city, brand_name, boat_name, adult_price_idr, seats_left")
        .gte("depart_at", new Date().toISOString())
        .order("depart_at")
        .limit(4),
      supabase.from("tour_packages").select("id, slug, title, summary, price_idr, duration_label, cover_path").eq("is_published", true).limit(3),
      supabase.from("ports").select("city").eq("is_active", true).order("city"),
    ])
    trips = tripRows
    packages = packageRows
    packageScores = await packageReviewScores((packageRows ?? []).map((item) => item.id))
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
            <p className="text-sm uppercase tracking-[0.18em] text-primary-foreground/70">{dict.home.eyebrow}</p>
            <h1 className="mt-3 font-display text-5xl leading-[0.95] md:text-7xl">{dict.home.headline}</h1>
            <p className="mt-4 max-w-xl text-primary-foreground/80">{dict.home.description}</p>
          </div>
          <Card className="p-4 text-foreground">
            <form action="/jadwal" className="grid gap-3">
              <fieldset className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                  <input type="radio" name="jenis" value="sj" defaultChecked />
                  {dict.home.oneWay}
                </label>
                <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                  <input type="radio" name="jenis" value="pp" />
                  {dict.home.roundTrip}
                </label>
              </fieldset>
              <label className="text-sm">
                {dict.home.from}
                <select name="asal" className="mt-1 h-10 w-full rounded-md border bg-background px-2">
                  <option value="">{dict.home.allCities}</option>
                  {cities.map((city) => (
                    <option key={city}>{city}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                {dict.home.to}
                <select name="tujuan" className="mt-1 h-10 w-full rounded-md border bg-background px-2">
                  <option value="">{dict.home.allCities}</option>
                  {cities.map((city) => (
                    <option key={city}>{city}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                {dict.home.date}
                <input type="date" name="tanggal" className="mt-1 h-10 w-full rounded-md border bg-background px-2" />
              </label>
              <label className="text-sm">
                {dict.home.returnDate}
                <input type="date" name="tanggal_pulang" className="mt-1 h-10 w-full rounded-md border bg-background px-2" />
              </label>
              <Button type="submit" className="bg-coral text-white hover:bg-coral/90">
                {dict.home.seeDepartures}
              </Button>
            </form>
          </Card>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="flex items-end justify-between gap-4">
          <h2 className="font-display text-3xl">{dict.home.nextTrips}</h2>
          <Link href="/jadwal" className="text-sm underline">
            {dict.home.allSchedules}
          </Link>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {(trips ?? []).length === 0 ? <p className="text-muted-foreground">{dict.home.noTrips}</p> : null}
          {(trips ?? []).map((trip) => (
            <Link key={trip.id} href={`/jadwal/${trip.id}`} className="rounded-2xl border bg-card p-4 hover:border-sea">
              <p className="text-sm text-muted-foreground">
                {trip.brand_name} · {trip.boat_name}
              </p>
              <p className="mt-1 font-display text-2xl">
                {trip.origin_city} → {trip.destination_city}
              </p>
              <p className="mt-2 text-sm">
                {whenWita(trip.depart_at)} · {t(dict.home.seatsLeft, { count: trip.seats_left })}
              </p>
              <p className="mt-2 font-medium">{t(dict.home.adultFrom, { price: rupiah(trip.adult_price_idr) })}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-4 md:grid-cols-3">
        {[
          ["1", dict.home.steps.oneTitle, dict.home.steps.oneBody],
          ["2", dict.home.steps.twoTitle, dict.home.steps.twoBody],
          ["3", dict.home.steps.threeTitle, dict.home.steps.threeBody],
        ].map(([step, title, body]) => (
          <Card key={step} className="p-4">
            <p className="font-display text-4xl text-coral">{step}</p>
            <h3 className="mt-2 text-lg font-medium">{title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
          </Card>
        ))}
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-3xl">{dict.home.packages}</h2>
          <Link href="/paket/ai" className="text-sm underline">
            {dict.home.makeAiPackage}
          </Link>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {(packages ?? []).map((item) => {
            const score = packageScores.get(item.id)
            return (
            <Link key={item.slug} href={`/paket/${item.slug}`} className="overflow-hidden rounded-2xl border bg-card">
              {item.cover_path ? <ContentMedia path={item.cover_path} kind="photo" title={item.title} /> : null}
              <div className="p-4">
              <p className="text-sm text-muted-foreground">{item.duration_label}</p>
              <h3 className="font-display text-2xl">{item.title}</h3>
              <p className="mt-2 text-sm">{item.summary}</p>
              {score ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  <span aria-hidden="true">{score.stars}</span>{" "}
                  {dict.reviews.card.replace("{score}", score.average).replace("{count}", String(score.count))}
                </p>
              ) : null}
              <p className="mt-3 font-medium">{rupiah(item.price_idr)}</p>
              </div>
            </Link>
            )
          })}
        </div>
      </section>
    </div>
  )
}
