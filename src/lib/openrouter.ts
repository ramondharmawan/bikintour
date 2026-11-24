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
    summary: `Rencana sementara tanpa kunci OpenRouter. Paket ini memakai contoh jadwal boat di katalog dan bisa diganti setelah kunci API aktif.`,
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
      "Setelah kunci OpenRouter tersimpan, rencana akan disusun model AI.",
    ],
  }
}

function buildPrompt(input: OpenRouterTripContext) {
  // Hanya konteks trip yang pengguna kirim + cuplikan katalog publik.
  // Tidak mengirim email, nama akun, atau identitas pengguna ke OpenRouter.
  const cities = [...new Set(input.ports.map((p) => p.city))].slice(0, 12)
  const packages = input.packages.slice(0, 4).map((item) => ({
    title: item.title.slice(0, 80),
    price_idr: item.price_idr,
    duration_label: item.duration_label?.slice(0, 40) ?? null,
  }))
  const departures = input.departures.slice(0, 10).map((item) => ({
    id: item.id,
    from: item.origin_city,
    to: item.destination_city,
    depart_at: item.depart_at,
    adult_price_idr: item.adult_price_idr,
    seats_left: item.seats_left,
  }))
  // Minat teks bebas tidak dikirim ke OpenRouter — hanya kategori kasar.
  const interestHint = input.interests.trim() ? "ada minat khusus (detail disimpan lokal, tidak dikirim)" : "umum"
  // Anggaran dibulatkan ke pita agar tidak mengirim angka tepat pengunjung.
  const budgetBand = !input.budgetIdr
    ? "fleksibel"
    : input.budgetIdr < 1_000_000
      ? "di bawah 1jt"
      : input.budgetIdr < 3_000_000
        ? "1–3jt"
        : input.budgetIdr < 7_000_000
          ? "3–7jt"
          : "di atas 7jt"

  return [
    "Anda adalah perencana perjalanan BikinTour untuk Indonesia timur (Makassar, Bali, pulau sekitar).",
    "Buat paket tour dalam bahasa Indonesia yang praktis, bukan marketing kosong.",
    "Tiket boat HARUS merujuk jadwal yang ada di konteks jika cocok; isi suggested_departure_id dengan UUID itu.",
    "Jika tidak ada jadwal cocok, biarkan suggested_departure_id null dan beri boat_tip umum.",
    "Jangan mengarang pelabuhan atau operator di luar konteks.",
    "Harga estimated_total_idr adalah indikasi total perjalanan (boat + aktivitas kasar), integer rupiah.",
    "Balas HANYA JSON valid sesuai skema, tanpa markdown.",
    "",
    `Permintaan: ${input.days} hari, ${input.travelers} orang, ${input.origin} → ${input.destination}.`,
    `Anggaran (pita): ${budgetBand}.`,
    `Minat: ${interestHint}.`,
    `Kota pelabuhan: ${JSON.stringify(cities)}`,
    `Paket katalog: ${JSON.stringify(packages)}`,
    `Jadwal terbit: ${JSON.stringify(departures)}`,
    "",
    "Skema JSON:",
    JSON.stringify({
      title: "string",
      summary: "string",
      duration_label: "string",
      estimated_total_idr: 0,
      highlights: ["string"],
      days: [
        {
          day: 1,
          title: "string",
          activities: ["string"],
          boat_tip: "string|null",
          suggested_departure_id: "uuid|null",
        },
      ],
      booking_notes: ["string"],
    }),
  ].join("\n")
}

export async function generateAiTourPlan(input: OpenRouterTripContext): Promise<{
  plan: AiTourPlan
  model: string
  usedFallback: boolean
}> {
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    return { plan: mockPlan(input), model: "fallback-local", usedFallback: true }
  }

  const rawModel = process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini"
  const model = /^[a-z0-9_./:-]{3,80}$/i.test(rawModel) ? rawModel : "openai/gpt-4o-mini"
  // URL tetap ke OpenRouter — tidak menerima host dari input pengunjung.
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": process.env.APP_BASE_URL || "https://bikintour.apps.grok.bot",
      "X-Title": "BikinTour",
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "Anda mengeluarkan JSON paket tour BikinTour." },
        { role: "user", content: buildPrompt(input) },
      ],
    }),
  })

  if (!response.ok) {
    throw new Error(`Layanan AI sementara gagal (${response.status}). Coba lagi nanti.`)
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const raw = payload.choices?.[0]?.message?.content
  if (!raw) throw new Error("OpenRouter tidak mengembalikan isi.")

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error("Respons AI bukan JSON yang valid.")
  }

  const plan = aiTourPlanSchema.parse(parsed)
  const allowed = new Set(input.departures.map((item) => item.id))
  plan.days = plan.days.map((day) => ({
    ...day,
    suggested_departure_id:
      day.suggested_departure_id && allowed.has(day.suggested_departure_id)
        ? day.suggested_departure_id
        : null,
  }))

  return { plan, model, usedFallback: false }
}
