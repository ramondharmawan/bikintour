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

/**
 * Perencana lokal dari katalog publik — tidak mengirim data pengunjung ke pihak ketiga.
 * Minat/anggaran tepat dipakai hanya untuk penyesuaian lokal ringan di mock.
 */
export async function generateAiTourPlan(input: OpenRouterTripContext): Promise<{
  plan: AiTourPlan
  model: string
  usedFallback: boolean
}> {
  const allowedCities = new Set(input.ports.map((p) => p.city))
  const origin = allowedCities.has(input.origin) ? input.origin : [...allowedCities][0] || input.origin
  const destination = allowedCities.has(input.destination)
    ? input.destination
    : [...allowedCities].find((c) => c !== origin) || input.destination

  const plan = mockPlan({
    ...input,
    origin,
    destination,
    // Jangan teruskan teks minat mentah ke lapisan mana pun di luar DB lokal.
    interests: "",
  })
  return { plan, model: "local-catalog", usedFallback: true }
}
