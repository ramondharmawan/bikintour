import { z } from "zod"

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

function mockPlan(input: OpenRouterTripContext): AiTourPlan {
  const sample = input.departures[0]
  const days = Array.from({ length: input.days }, (_, index) => {
    const day = index + 1
    if (day === 1) {
      return {
        day,
        title: `Berangkat dari ${input.origin}`,
        activities: [
          `Kumpul di pelabuhan ${input.origin} 45 menit sebelum jadwal.`,
          "Cek tiket digital dan identitas penumpang.",
          sample
            ? `Pertimbangkan ${sample.brand_name} ${sample.boat_name} ke ${sample.destination_city}.`
            : "Pilih keberangkatan terbit di katalog BikinTour.",
        ],
        boat_tip: "Kuota dikunci saat pesanan dibuat; bayar sebelum kedaluwarsa 30 menit.",
        suggested_departure_id: sample?.id ?? null,
      }
    }
    if (day === input.days) {
      return {
        day,
        title: `Pulang atau lanjut dari ${input.destination}`,
        activities: [
          `Waktu bebas di ${input.destination}.`,
          "Pesan tiket balik lebih awal jika weekend.",
          "Simpan kode tiket untuk check-in di dermaga.",
        ],
        boat_tip: null,
        suggested_departure_id: null,
      }
    }
    return {
      day,
      title: `Eksplor ${input.destination} · hari ${day}`,
      activities: [
        input.interests || "Pantai, snorkeling ringan, atau desa pesisir.",
        "Jaga buffer waktu ke pelabuhan jika ada cuaca buruk.",
        "Makan siang lokal dekat dermaga.",
      ],
      boat_tip: null,
      suggested_departure_id: null,
    }
  })

  const boatEstimate = (sample?.adult_price_idr ?? 150000) * input.travelers
  const landEstimate = Math.max(200000, Math.round((input.budgetIdr ?? 2_000_000) * 0.35))
  return {
    title: `${input.days} hari ${input.origin} → ${input.destination}`,
    summary: `Rencana disusun lokal dari katalog pelabuhan, paket, dan jadwal boat yang terbit — tanpa mengirim data trip ke pihak ketiga.`,
    duration_label: `${input.days} hari`,
    estimated_total_idr: boatEstimate + landEstimate,
    highlights: [
      `Fokus ${input.origin} ke ${input.destination}`,
      `${input.travelers} penumpang`,
      input.interests || "Ritme santai antar pulau",
      "Tiket boat dipesan terpisah dari jadwal terbit",
    ].slice(0, 4),
    days,
    booking_notes: [
      "Ini bukan voucher. Tiket boat tetap dipesan dari jadwal yang terbit.",
      "Harga indikasi belum termasuk biaya layanan platform di checkout.",
      "Rencana dihasilkan di server BikinTour dari data katalog publik.",
    ],
  }
}

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"

const PLAN_INSTRUCTIONS = `Kamu menyusun rencana perjalanan laut untuk BikinTour.
Balas hanya satu objek JSON, tanpa markdown.
Gunakan bahasa Indonesia.
Aturan:
- days panjangnya persis sesuai field days pada permintaan.
- suggested_departure_id hanya uuid dari daftar departures, atau null. Jangan mengarang jadwal.
- estimated_total_idr bilangan bulat rupiah, sebagai indikasi, bukan tagihan.
- highlights 2 sampai 6 butir. booking_notes 1 sampai 5 butir.
- Ini bukan voucher. Tiket boat tetap dipesan terpisah.`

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

async function completePlan(key: string, model: string, trip: OpenRouterTripContext, jsonMode: boolean) {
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
      temperature: 0.4,
      messages: [
        { role: "system", content: PLAN_INSTRUCTIONS },
        { role: "user", content: JSON.stringify(trip) },
      ],
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
  })
  if (!response.ok) return null
  const body = (await response.json()) as {
    model?: unknown
    choices?: Array<{ message?: { content?: unknown } }>
  }
  const plan = acceptPlan(parseModelJson(messageText(body.choices?.[0]?.message?.content)), trip)
  if (!plan) return null
  const reported = typeof body.model === "string" && body.model.trim() ? body.model.trim() : model
  return { plan, model: reported.slice(0, 200) }
}

async function requestOpenRouter(trip: OpenRouterTripContext) {
  const key = process.env.OPENROUTER_API_KEY?.trim()
  const model = process.env.OPENROUTER_MODEL?.trim() || "openrouter/auto"
  if (!key) return null
  const structured = await completePlan(key, model, trip, true)
  if (structured) return structured
  return completePlan(key, model, trip, false)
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
  try {
    const remote = await requestOpenRouter(trip)
    if (remote) return { ...remote, usedFallback: false }
  } catch {
    // Jaringan, batas waktu, atau JSON rusak: tetap beri rencana lokal.
  }
  return { plan: mockPlan(trip), model: "local-catalog", usedFallback: true }
}
