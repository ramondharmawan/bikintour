import { PendingLink as Link } from "@/components/pending-link"
import { notFound } from "next/navigation"
import { CheckoutGate } from "@/components/checkout-gate"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { aiTourPlanSchema } from "@/lib/openrouter"
import { rupiah, whenWita } from "@/lib/format"
import { requireUser } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function AiTourDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const query = await searchParams
  const { supabase } = await requireUser(`/paket/ai/${id}`)
  const { data } = await supabase.from("ai_tour_plans").select("*").eq("id", id).maybeSingle()
  if (!data) notFound()

  const parsed = aiTourPlanSchema.safeParse(data.plan)
  if (!parsed.success) notFound()
  const plan = parsed.data

  const departureIds = plan.days
    .map((day) => day.suggested_departure_id)
    .filter((value): value is string => Boolean(value))
  const { data: trips } = departureIds.length
    ? await supabase
        .from("public_departures")
        .select("id, origin_city, destination_city, depart_at, brand_name, boat_name, adult_price_idr, seats_left")
        .in("id", departureIds)
    : { data: [] as Array<{
        id: string
        origin_city: string
        destination_city: string
        depart_at: string
        brand_name: string
        boat_name: string
        adult_price_idr: number | null
        seats_left: number
      }> }

  const tripMap = new Map((trips ?? []).map((trip) => [trip.id, trip]))

  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div>
        <p className="text-sm text-muted-foreground">
          {data.origin_city} → {data.destination_city} · {plan.duration_label}
          {data.model === "fallback-local" || data.model === "local-catalog"
            ? " · disusun lokal dari katalog"
            : null}
        </p>
        <h1 className="mt-2 font-display text-4xl md:text-5xl">{plan.title}</h1>
        <p className="mt-3 text-lg">{plan.summary}</p>
        <p className="mt-2 font-medium">Indikasi total {rupiah(plan.estimated_total_idr)}</p>
      </div>

      <ul className="space-y-1 text-sm">
        {plan.highlights.map((item) => (
          <li key={item}>· {item}</li>
        ))}
      </ul>

      <section className="space-y-4">
        {plan.days.map((day) => {
          const trip = day.suggested_departure_id ? tripMap.get(day.suggested_departure_id) : null
          return (
            <div key={day.day} className="rounded-2xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">Hari {day.day}</p>
              <h2 className="font-display text-2xl">{day.title}</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {day.activities.map((activity) => (
                  <li key={activity}>{activity}</li>
                ))}
              </ul>
              {day.boat_tip ? <p className="mt-3 text-sm text-muted-foreground">{day.boat_tip}</p> : null}
              {trip ? (
                <div className="mt-3 rounded-xl border bg-background p-3 text-sm">
                  <p className="font-medium">
                    {trip.origin_city} → {trip.destination_city}
                  </p>
                  <p className="text-muted-foreground">
                    {trip.brand_name} · {trip.boat_name} · {whenWita(trip.depart_at)} · sisa {trip.seats_left}
                  </p>
                  <p className="mt-1">Dewasa mulai {rupiah(trip.adult_price_idr)}</p>
                  <Button asChild size="sm" className="mt-2">
                    <Link href={`/jadwal/${trip.id}`}>Pesan tiket boat</Link>
                  </Button>
                </div>
              ) : null}
            </div>
          )
        })}
      </section>

      <section className="rounded-2xl border bg-card p-4 text-sm">
        <h2 className="font-medium">Catatan booking</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {plan.booking_notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </section>

      <Flash error={query.error} ok={query.ok} />
      {plan.estimated_total_idr > 0 ? (
        <div className="space-y-2">
          <CheckoutGate kind="ai_tour" refId={data.id} back={`/paket/ai/${data.id}`} unitPrice={plan.estimated_total_idr} fixedParticipants={data.travelers} />
          <p className="text-xs text-muted-foreground">
            Total mengikuti indikasi rencana untuk {data.travelers} peserta. Tim BikinTour mengonfirmasi jadwal dan kursi boat setelah pembayaran; tiket boat pada rencana tidak otomatis dipesan.
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href="/paket/ai">Buat lagi</Link>
        </Button>
        <Button asChild>
          <Link href="/jadwal">Semua jadwal boat</Link>
        </Button>
      </div>
    </article>
  )
}
