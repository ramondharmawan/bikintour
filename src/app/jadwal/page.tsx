import { PendingLink as Link } from "@/components/pending-link"
import { Flash } from "@/components/flash"
import { ScheduleSearchForm } from "@/components/schedule-search-form"
import { t } from "@/i18n/dictionaries"
import { getI18n } from "@/i18n/get-locale"
import { rupiah, whenWita } from "@/lib/format"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

type Trip = {
  id: string
  origin_name: string
  destination_name: string
  origin_city: string
  destination_city: string
  brand_name: string
  boat_name: string
  depart_at: string
  seats_left: number
  sell_quota: number
  adult_price_idr: number | null
}

function dayRange(date: string) {
  const start = new Date(`${date}T00:00:00+08:00`)
  const end = new Date(start.getTime() + 24 * 3600_000)
  return { start: start.toISOString(), end: end.toISOString() }
}

async function loadTrips(
  supabase: Awaited<ReturnType<typeof createClient>>,
  filters: { asal?: string; tujuan?: string; tanggal?: string; after?: string },
) {
  let request = supabase
    .from("public_departures")
    .select("*")
    .gte("depart_at", filters.after || new Date().toISOString())
    .order("depart_at")
  if (filters.asal) request = request.eq("origin_city", filters.asal)
  if (filters.tujuan) request = request.eq("destination_city", filters.tujuan)
  if (filters.tanggal) {
    const range = dayRange(filters.tanggal)
    request = request.gte("depart_at", range.start).lt("depart_at", range.end)
  }
  const result = await request.limit(50)
  return { data: (result.data ?? []) as Trip[], error: result.error }
}

function TripCard({
  trip,
  action,
  seatsLabel,
}: {
  trip: Trip
  action: { href: string; label: string; primary?: boolean }
  seatsLabel: string
}) {
  return (
    <Link
      href={action.href}
      className="relative z-10 grid gap-3 rounded-2xl border bg-card p-4 transition hover:border-sea focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:grid-cols-[1.4fr_1fr_auto] md:items-center"
    >
      <div>
        <p className="font-display text-2xl">
          {trip.origin_name} → {trip.destination_name}
        </p>
        <p className="text-sm text-muted-foreground">
          {trip.brand_name} · {trip.boat_name}
        </p>
      </div>
      <div className="text-sm">
        <p>{whenWita(trip.depart_at)}</p>
        <p className="text-muted-foreground">{seatsLabel}</p>
      </div>
      <div className="flex flex-col items-start gap-2 md:items-end">
        <p className="font-medium">{rupiah(trip.adult_price_idr)}</p>
        <span
          className={`inline-flex h-10 min-w-28 items-center justify-center rounded-md px-4 text-sm font-medium ${
            action.primary ? "bg-coral text-white" : "border bg-background"
          }`}
        >
          {action.label}
        </span>
      </div>
    </Link>
  )
}

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { dict } = await getI18n()
  const s = dict.schedule
  const jenis = query.jenis === "pp" ? "pp" : "sj"
  const selectedOutboundId = query.pergi || ""

  let outbound: Trip[] = []
  let returns: Trip[] = []
  let selectedOutbound: Trip | null = null
  let error: { message: string } | null = null
  let cities: string[] = []
  const sampleRoutes: Array<{ asal: string; tujuan: string }> = []

  try {
    const supabase = await createClient()
    await supabase.rpc("expire_unpaid_bookings")
    const { data: ports } = await supabase.from("ports").select("city").eq("is_active", true).order("city")
    cities = [...new Set((ports ?? []).map((port) => port.city))]

    const ppReady = jenis !== "pp" || Boolean(query.asal && query.tujuan)
    if (ppReady) {
      const outboundResult = await loadTrips(supabase, {
        asal: query.asal,
        tujuan: query.tujuan,
        tanggal: query.tanggal,
      })
      outbound = outboundResult.data
      error = outboundResult.error
    }

    if (selectedOutboundId) {
      selectedOutbound = outbound.find((trip) => trip.id === selectedOutboundId) ?? null
      if (!selectedOutbound) {
        const { data } = await supabase.from("public_departures").select("*").eq("id", selectedOutboundId).maybeSingle()
        selectedOutbound = (data as Trip | null) ?? null
      }
    }

    if (jenis === "pp" && selectedOutbound) {
      const returnResult = await loadTrips(supabase, {
        asal: selectedOutbound.destination_city,
        tujuan: selectedOutbound.origin_city,
        tanggal: query.tanggal_pulang,
        after: selectedOutbound.depart_at,
      })
      returns = returnResult.data.filter((trip) => trip.depart_at > selectedOutbound!.depart_at)
      if (returnResult.error) error = returnResult.error
    }

    const { data: samples } = await supabase
      .from("public_departures")
      .select("origin_city, destination_city")
      .gte("depart_at", new Date().toISOString())
      .order("depart_at")
      .limit(20)
    const seen = new Set<string>()
    for (const row of samples ?? []) {
      const key = `${row.origin_city}|${row.destination_city}`
      if (seen.has(key)) continue
      seen.add(key)
      sampleRoutes.push({ asal: row.origin_city, tujuan: row.destination_city })
      if (sampleRoutes.length >= 4) break
    }
  } catch (err) {
    error = { message: err instanceof Error ? err.message : "Koneksi data belum siap." }
  }

  const pickingReturn = jenis === "pp" && Boolean(selectedOutbound)
  const ppNeedsCities = jenis === "pp" && !(query.asal && query.tujuan) && !pickingReturn
  const emptyOutbound = !pickingReturn && !ppNeedsCities && outbound.length === 0
  const emptyReturn = pickingReturn && returns.length === 0

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="max-w-2xl">
        <h1 className="font-display text-4xl md:text-5xl">{s.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{s.intro}</p>
      </div>

      <ScheduleSearchForm
        cities={cities}
        labels={{
          purchaseType: s.purchaseType,
          oneWay: s.oneWay,
          roundTrip: s.roundTrip,
          from: s.from,
          to: s.to,
          pickOrigin: s.pickOrigin,
          pickDestination: s.pickDestination,
          allCities: s.allCities,
          swap: s.swap,
          departDate: s.departDate,
          returnDate: s.returnDate,
          search: s.search,
          tipRound: s.tipRound,
          tipOneWay: s.tipOneWay,
        }}
        defaults={{
          jenis,
          asal: query.asal,
          tujuan: query.tujuan,
          tanggal: query.tanggal,
          tanggal_pulang: query.tanggal_pulang,
        }}
      />

      <Flash error={error?.message} />

      {jenis === "pp" ? (
        <ol className="flex flex-wrap gap-4 text-sm">
          <li className={pickingReturn ? "text-muted-foreground" : "font-medium text-sea"}>{s.step1}</li>
          <li className={pickingReturn ? "font-medium text-sea" : "text-muted-foreground"}>{s.step2}</li>
          <li className="text-muted-foreground">{s.step3}</li>
        </ol>
      ) : null}

      {ppNeedsCities ? (
        <div className="rounded-2xl border border-dashed bg-card/60 p-4 text-sm text-muted-foreground">{s.needCities}</div>
      ) : null}

      {pickingReturn && selectedOutbound ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl">{s.outboundSelected}</h2>
            <Link
              href={`/jadwal?jenis=pp&asal=${encodeURIComponent(query.asal || selectedOutbound.origin_city)}&tujuan=${encodeURIComponent(query.tujuan || selectedOutbound.destination_city)}&tanggal=${query.tanggal || ""}&tanggal_pulang=${query.tanggal_pulang || ""}`}
              className="text-sm underline"
            >
              {s.changeOutbound}
            </Link>
          </div>
          <TripCard
            trip={selectedOutbound}
            seatsLabel={t(s.seats, { left: selectedOutbound.seats_left, quota: selectedOutbound.sell_quota })}
            action={{ href: `/jadwal/${selectedOutbound.id}`, label: s.outboundDetail, primary: false }}
          />
          <h2 className="pt-2 font-display text-2xl">{s.pickReturn}</h2>
          {emptyReturn ? (
            <div className="rounded-2xl border border-dashed bg-card/60 p-4 text-sm text-muted-foreground">
              <p>{s.noReturn}</p>
              <p className="mt-1">{s.noReturnHint}</p>
            </div>
          ) : null}
          <div className="space-y-3">
            {returns.map((trip) => (
              <TripCard
                key={trip.id}
                trip={trip}
                seatsLabel={t(s.seats, { left: trip.seats_left, quota: trip.sell_quota })}
                action={{
                  href: `/jadwal/${selectedOutbound.id}?pulang=${trip.id}&jenis=pp`,
                  label: s.bookRound,
                  primary: true,
                }}
              />
            ))}
          </div>
        </section>
      ) : null}

      {!pickingReturn && !ppNeedsCities ? (
        <section className="space-y-3">
          <h2 className="font-display text-2xl">{jenis === "pp" ? s.pickOutbound : s.results}</h2>
          {emptyOutbound ? (
            <div className="space-y-3 rounded-2xl border border-dashed bg-card/60 p-5 text-sm">
              <p className="text-muted-foreground">{s.empty}</p>
              <p className="text-muted-foreground">{s.emptyHint}</p>
              <div className="flex flex-wrap gap-2">
                {sampleRoutes.map((route) => (
                  <Link
                    key={`${route.asal}-${route.tujuan}`}
                    href={`/jadwal?jenis=${jenis}&asal=${encodeURIComponent(route.asal)}&tujuan=${encodeURIComponent(route.tujuan)}`}
                    className="rounded-md border bg-background px-3 py-2 hover:border-sea"
                  >
                    {route.asal} → {route.tujuan}
                  </Link>
                ))}
                <Link href="/jadwal" className="rounded-md border bg-background px-3 py-2 underline">
                  {s.showAll}
                </Link>
              </div>
            </div>
          ) : null}
          <div className="space-y-3">
            {outbound.map((trip) => (
              <TripCard
                key={trip.id}
                trip={trip}
                seatsLabel={t(s.seats, { left: trip.seats_left, quota: trip.sell_quota })}
                action={
                  jenis === "pp"
                    ? {
                        href: `/jadwal?jenis=pp&asal=${encodeURIComponent(query.asal || trip.origin_city)}&tujuan=${encodeURIComponent(query.tujuan || trip.destination_city)}&tanggal=${query.tanggal || ""}&tanggal_pulang=${query.tanggal_pulang || ""}&pergi=${trip.id}`,
                        label: s.selectOutbound,
                        primary: true,
                      }
                    : {
                        href: `/jadwal/${trip.id}`,
                        label: s.book,
                        primary: true,
                      }
                }
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}
