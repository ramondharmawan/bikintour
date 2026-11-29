import { z } from "zod"
import { buildAiOffer, offerPlan, textMentionsDropped, type BuiltOffer } from "@/lib/ai-offer"

export const aiTourPlanSchema = z.object({
  title: z.string().min(3).max(120),
  summary: z.string().min(10).max(400),
  duration_label: z.string().min(2).max(60),
  estimated_total_idr: z.number().int().nonnegative(),
  highlights: z.array(z.string().min(2).max(120)).min(2).max(6),
  days: z
    .array(
      z.object({
        day: z.number().int().positive(),
        title: z.string().min(2).max(100),
        activities: z.array(z.string().min(2).max(200)).min(1).max(6),
        boat_tip: z.string().max(240).optional().nullable(),
        suggested_departure_id: z.string().uuid().optional().nullable(),
      }),
    )
    .min(1)
    .max(14),
  booking_notes: z.array(z.string().min(2).max(200)).min(1).max(5),
})

export type AiTourPlan = z.infer<typeof aiTourPlanSchema>

export type OpenRouterTripContext = {
  origin: string
  destination: string
  days: number
  travelers: number
  budgetIdr: number | null
  interests: string
  ports: Array<{ city: string; name: string }>
  packages: Array<{ title: string; summary: string | null; price_idr: number; duration_label: string | null }>
  departures: Array<{
    id: string
    origin_city: string
    destination_city: string
    depart_at: string
    brand_name: string
    boat_name: string
    adult_price_idr: number | null
    seats_left: number
  }>
}

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"

const PLAN_INSTRUCTIONS = `Kamu menulis rencana perjalanan untuk BikinTour dari keputusan yang sudah dihitung.
Balas hanya satu objek JSON, tanpa markdown.
Gunakan bahasa Indonesia.
Aturan:
- Kegiatan hanya di allowed_places. Jangan masukkan dropped_places ke judul, ringkasan, highlight, atau kegiatan.
- days panjangnya persis sesuai permintaan.
- suggested_departure_id hanya uuid dari departures, atau null.
- estimated_total_idr harus persis total_idr. Jangan menghitung harga sendiri.
- highlights 2 sampai 6 butir. booking_notes 1 sampai 5 butir.
- Ini bukan voucher.`

function scopedTrip(input: OpenRouterTripContext): OpenRouterTripContext {
  const allowedCities = new Set(input.ports.map((port) => port.city))
  const origin = allowedCities.has(input.origin) ? input.origin : [...allowedCities][0] || input.origin
  const destination = allowedCities.has(input.destination)
    ? input.destination
    : [...allowedCities].find((city) => city !== origin) || input.destination
  return { ...input, origin, destination }
}

function messageText(content: unknown) {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return ""
  return content
    .map((part) => {
      if (typeof part === "string") return part
      if (part && typeof part === "object" && "text" in part && typeof part.text === "string") return part.text
      return ""
    })
    .join("")
}

function parseModelJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
  try {
    return JSON.parse(trimmed)
  } catch {
    const start = trimmed.indexOf("{")
    const end = trimmed.lastIndexOf("}")
    if (start === -1 || end <= start) return null
    try {
      return JSON.parse(trimmed.slice(start, end + 1))
    } catch {
      return null
    }
  }
}

function normalizeCandidate(value: unknown) {
  if (!value || typeof value !== "object") return value
  const plan = value as Record<string, unknown>
  if (typeof plan.estimated_total_idr === "string") {
    plan.estimated_total_idr = Number(plan.estimated_total_idr.replace(/\D/g, ""))
  } else if (typeof plan.estimated_total_idr === "number") {
    plan.estimated_total_idr = Math.round(plan.estimated_total_idr)
  }
  if (!Array.isArray(plan.days)) return plan
  plan.days = plan.days.map((day) => {
    if (!day || typeof day !== "object") return day
    const row = day as Record<string, unknown>
    if (typeof row.day === "string") row.day = Number(row.day)
    if (typeof row.activities === "string") row.activities = [row.activities]
    if (
      typeof row.suggested_departure_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.suggested_departure_id)
    ) {
      row.suggested_departure_id = null
    }
    return row
  })
  return plan
}

function acceptPlan(value: unknown, input: OpenRouterTripContext): AiTourPlan | null {
  const parsed = aiTourPlanSchema.safeParse(normalizeCandidate(value))
  if (!parsed.success || parsed.data.days.length !== input.days) return null
  const allowed = new Set(input.departures.map((departure) => departure.id))
  return {
    ...parsed.data,
    days: parsed.data.days.map((day, index) => ({
      ...day,
      day: index + 1,
      suggested_departure_id:
        day.suggested_departure_id && allowed.has(day.suggested_departure_id)
          ? day.suggested_departure_id
          : null,
    })),
  }
}

function applyOffer(plan: AiTourPlan, offer: BuiltOffer): AiTourPlan {
  const notes = [offer.priceNote, ...offer.dropped.map((item) => item.reason), ...plan.booking_notes]
  const unique: string[] = []
  for (const note of notes) {
    const text = note.trim().slice(0, 200)
    if (text.length < 2 || unique.includes(text)) continue
    unique.push(text)
    if (unique.length === 5) break
  }
  return {
    ...plan,
    estimated_total_idr: offer.totalIdr,
    booking_notes: unique.length ? unique : ["Ini bukan voucher."],
  }
}

async function completePlan(
  key: string,
  model: string,
  trip: OpenRouterTripContext,
  offer: BuiltOffer,
  jsonMode: boolean,
  remind: boolean,
) {
  const allowedIds = new Set(offer.departures.map((row) => row.id))
  const response = await fetch(OPENROUTER_URL, {
    method: "POST",
    signal: AbortSignal.timeout(25_000),
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "HTTP-Referer": process.env.APP_BASE_URL || "https://bikintour.com",
      "X-Title": "BikinTour",
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      messages: [
        {
          role: "system",
          content: remind
            ? `${PLAN_INSTRUCTIONS}\nJangan sebut tempat ini sama sekali kecuali di booking_notes: ${offer.dropped.map((item) => item.name).join(", ")}.`
            : PLAN_INSTRUCTIONS,
        },
        {
          role: "user",
          content: JSON.stringify({
            origin: trip.origin,
            destination: trip.destination,
            days: trip.days,
            travelers: trip.travelers,
            interests: trip.interests,
            allowed_places: offer.kept.map((place) => place.name),
            dropped_places: offer.dropped,
            total_idr: offer.totalIdr,
            departures: offer.departures,
          }),
        },
      ],
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
  })
  if (!response.ok) return null
  const body = (await response.json()) as {
    model?: unknown
    choices?: Array<{ message?: { content?: unknown } }>
  }
  const draft = acceptPlan(parseModelJson(messageText(body.choices?.[0]?.message?.content)), {
    ...trip,
    departures: trip.departures.filter((row) => allowedIds.has(row.id)),
  })
  if (!draft || textMentionsDropped(draft, offer.dropped)) return null
  const reported = typeof body.model === "string" && body.model.trim() ? body.model.trim() : model
  return { plan: applyOffer(draft, offer), model: reported.slice(0, 200) }
}

async function requestOpenRouter(trip: OpenRouterTripContext, offer: BuiltOffer) {
  const key = process.env.OPENROUTER_API_KEY?.trim()
  const model = process.env.OPENROUTER_MODEL?.trim() || "openrouter/auto"
  if (!key) return null
  const structured = await completePlan(key, model, trip, offer, true, false)
  if (structured) return structured
  return completePlan(key, model, trip, offer, false, true)
}

/**
 * Minta rencana ke OpenRouter dari katalog publik.
 * Kalau kunci kosong atau jawaban tidak valid, pakai rencana lokal.
 */
export async function generateAiTourPlan(input: OpenRouterTripContext): Promise<{
  plan: AiTourPlan
  model: string
  usedFallback: boolean
}> {
  const trip = scopedTrip(input)
  const offer = buildAiOffer(trip)
  try {
    const remote = await requestOpenRouter(trip, offer)
    if (remote) return { ...remote, usedFallback: false }
  } catch {
    // Jaringan atau batas waktu: tetap beri rute yang sudah dihitung.
  }
  const local = aiTourPlanSchema.parse(offerPlan(trip, offer))
  return { plan: local, model: "local-catalog", usedFallback: true }
}
