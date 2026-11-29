type GeoPlace = {
  id: string
  name: string
  region: string
  family: string
  aliases: string[]
  lat: number
  lng: number
}

export type OfferPackage = {
  title: string
  summary: string | null
  price_idr: number
  duration_label: string | null
}

export type OfferDeparture = {
  id: string
  origin_city: string
  destination_city: string
  adult_price_idr: number | null
  brand_name: string
  boat_name: string
}

export type OfferInput = {
  origin: string
  destination: string
  days: number
  travelers: number
  interests: string
  packages: OfferPackage[]
  departures: OfferDeparture[]
}

export type BuiltOffer = {
  hours: number | null
  budgetMinutes: number
  kept: GeoPlace[]
  dropped: Array<{ name: string; reason: string }>
  boatIdr: number
  landIdr: number
  totalIdr: number
  priceNote: string
  catalogLand: boolean
  departures: OfferDeparture[]
}

const PLACES: GeoPlace[] = [
  { id: "uluwatu", name: "Uluwatu", region: "bali", family: "bali", aliases: ["pura uluwatu", "uluwatu"], lat: -8.829, lng: 115.085 },
  { id: "nusa-dua", name: "Nusa Dua", region: "bali", family: "bali", aliases: ["nusa dua"], lat: -8.8, lng: 115.23 },
  { id: "sanur", name: "Sanur", region: "bali", family: "bali", aliases: ["sanur"], lat: -8.683, lng: 115.263 },
  { id: "kuta", name: "Kuta", region: "bali", family: "bali", aliases: ["kuta"], lat: -8.718, lng: 115.169 },
  { id: "seminyak", name: "Seminyak", region: "bali", family: "bali", aliases: ["seminyak"], lat: -8.69, lng: 115.168 },
  { id: "canggu", name: "Canggu", region: "bali", family: "bali", aliases: ["canggu"], lat: -8.648, lng: 115.138 },
  { id: "tanah-lot", name: "Tanah Lot", region: "bali", family: "bali", aliases: ["tanah lot"], lat: -8.621, lng: 115.087 },
  { id: "ubud", name: "Ubud", region: "bali", family: "bali", aliases: ["ubud"], lat: -8.507, lng: 115.262 },
  { id: "bedugul", name: "Bedugul", region: "bali", family: "bali", aliases: ["bedugul"], lat: -8.275, lng: 115.167 },
  { id: "lovina", name: "Lovina", region: "bali", family: "bali", aliases: ["lovina"], lat: -8.16, lng: 115.025 },
  { id: "padangbai", name: "Padangbai", region: "bali", family: "bali", aliases: ["padang bai", "padangbai"], lat: -8.529, lng: 115.507 },
  { id: "candidasa", name: "Candidasa", region: "bali", family: "bali", aliases: ["candidasa"], lat: -8.508, lng: 115.565 },
  { id: "amed", name: "Amed", region: "bali", family: "bali", aliases: ["amed"], lat: -8.346, lng: 115.667 },
  { id: "nusa-penida", name: "Nusa Penida", region: "bali-penida", family: "bali", aliases: ["nusa penida", "penida"], lat: -8.727, lng: 115.544 },
  { id: "paotere", name: "Paotere", region: "makassar", family: "makassar", aliases: ["paotere"], lat: -5.113, lng: 119.421 },
  { id: "losari", name: "Losari", region: "makassar", family: "makassar", aliases: ["losari"], lat: -5.143, lng: 119.41 },
  { id: "samalona", name: "Samalona", region: "makassar-island", family: "makassar", aliases: ["samalona"], lat: -5.125, lng: 119.34 },
  { id: "labuan-bajo", name: "Labuan Bajo", region: "labuan-bajo", family: "komodo", aliases: ["labuan bajo"], lat: -8.496, lng: 119.887 },
  { id: "komodo", name: "Komodo", region: "komodo-island", family: "komodo", aliases: ["pulau komodo", "komodo"], lat: -8.554, lng: 119.447 },
  { id: "gili", name: "Gili Trawangan", region: "gili", family: "lombok", aliases: ["gili trawangan", "gili"], lat: -8.35, lng: 116.037 },
]

const HOPS: Record<string, Record<string, number>> = {
  sanur: { "nusa-penida": 50 },
  "nusa-penida": { sanur: 50, padangbai: 40 },
  padangbai: { "nusa-penida": 40 },
  paotere: { samalona: 25 },
  losari: { samalona: 30 },
  samalona: { paotere: 25, losari: 30 },
  "labuan-bajo": { komodo: 45 },
  komodo: { "labuan-bajo": 45 },
}

const CITY_REGION: Record<string, string> = {
  denpasar: "bali",
  badung: "bali",
  gianyar: "bali",
  tabanan: "bali",
  buleleng: "bali",
  karangasem: "bali",
  "nusa penida": "bali-penida",
  makassar: "makassar",
  "manggarai barat": "labuan-bajo",
  "lombok utara": "gili",
  batam: "batam",
  sorong: "raja-ampat",
  "raja ampat": "raja-ampat",
}

const REGION_ANCHOR: Record<string, string> = {
  bali: "sanur",
  "bali-penida": "nusa-penida",
  makassar: "paotere",
  "makassar-island": "samalona",
  "labuan-bajo": "labuan-bajo",
  "komodo-island": "komodo",
  gili: "gili",
}

const DWELL_MINUTES = 60

function haversineKm(a: GeoPlace, b: GeoPlace) {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const lat1 = a.lat * rad
  const lat2 = b.lat * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}

export function driveMinutes(a: GeoPlace, b: GeoPlace) {
  if (a.id === b.id) return 0
  const hop = HOPS[a.id]?.[b.id]
  if (hop) return hop
  if (a.region !== b.region) return null
  const roadKm = haversineKm(a, b) * 1.45
  return Math.max(12, Math.round((roadKm / 30) * 60))
}

function placeById(id: string) {
  return PLACES.find((place) => place.id === id) ?? null
}

function mentions(text: string) {
  const hay = text.toLowerCase()
  const found: Array<{ index: number; place: GeoPlace }> = []
  for (const place of PLACES) {
    let index = -1
    for (const alias of place.aliases) {
      const at = hay.indexOf(alias)
      if (at !== -1 && (index === -1 || at < index)) index = at
    }
    if (index !== -1) found.push({ index, place })
  }
  found.sort((a, b) => a.index - b.index)
  const seen = new Set<string>()
  return found
    .filter((item) => (seen.has(item.place.id) ? false : seen.add(item.place.id)))
    .map((item) => item.place)
}

function fitRoute(start: GeoPlace, candidates: GeoPlace[], budgetMinutes: number) {
  const kept = [start]
  const dropped: BuiltOffer["dropped"] = []
  let used = DWELL_MINUTES
  const pending = candidates.filter((place) => place.id !== start.id)
  while (pending.length) {
    const last = kept[kept.length - 1]
    pending.sort((a, b) => (driveMinutes(last, a) ?? 1e9) - (driveMinutes(last, b) ?? 1e9))
    const next = pending.shift()
    if (!next) break
    const minutes = driveMinutes(last, next)
    if (minutes == null) {
      dropped.push({ name: next.name, reason: `${last.name} ke ${next.name} tidak satu jalur mobil.` })
      continue
    }
    if (used + minutes + DWELL_MINUTES > budgetMinutes) {
      dropped.push({
        name: next.name,
        reason: `${last.name} ke ${next.name} sekitar ${minutes} menit mobil, tidak muat dalam ${Math.round(budgetMinutes / 60)} jam.`,
      })
      continue
    }
    used += minutes + DWELL_MINUTES
    kept.push(next)
  }
  return { kept, dropped }
}

function roundThousand(value: number) {
  return Math.max(0, Math.round(value / 1000) * 1000)
}

function packageText(pkg: OfferPackage) {
  return `${pkg.title} ${pkg.summary ?? ""}`.toLowerCase()
}

function packageFamily(pkg: OfferPackage) {
  const text = packageText(pkg)
  return PLACES.find((place) => place.aliases.some((alias) => text.includes(alias)))?.family ?? null
}

function landQuote(packages: OfferPackage[], family: string | null, halfDay: boolean, days: number, keptNames: string[]) {
  const ranked = packages
    .map((pkg) => {
      const text = packageText(pkg)
      const fam = packageFamily(pkg)
      let score = fam && fam === family ? 10 : 0
      for (const name of keptNames) {
        if (text.includes(name.toLowerCase())) score += 5
      }
      return { pkg, score, half: /setengah/i.test(pkg.duration_label ?? "") }
    })
    .sort((a, b) => b.score - a.score)
  const sameFamily = ranked.filter((item) => item.score >= 10)
  const pool = sameFamily.length ? sameFamily : ranked
  const chosen = pool.find((item) => item.half === halfDay) ?? pool[0]
  if (!chosen) return { price: 0, source: null as string | null, catalog: false, halfRate: false }
  if (halfDay && chosen.half) return { price: chosen.pkg.price_idr, source: chosen.pkg.title, catalog: chosen.score >= 10, halfRate: false }
  if (!halfDay && !chosen.half) {
    return { price: chosen.pkg.price_idr * days, source: chosen.pkg.title, catalog: chosen.score >= 10, halfRate: false }
  }
  if (halfDay) {
    return { price: roundThousand(chosen.pkg.price_idr * 0.6), source: chosen.pkg.title, catalog: false, halfRate: true }
  }
  return { price: roundThousand((chosen.pkg.price_idr / 0.6) * days), source: chosen.pkg.title, catalog: false, halfRate: false }
}

function boatQuote(input: OfferInput) {
  const outbound = input.departures.find(
    (row) => row.origin_city === input.origin && row.destination_city === input.destination && row.adult_price_idr != null,
  )
  const inbound = input.departures.find(
    (row) => row.origin_city === input.destination && row.destination_city === input.origin && row.adult_price_idr != null,
  )
  const legs = [outbound, inbound].filter((row): row is OfferDeparture => Boolean(row))
  const unique = legs.filter((row, index) => legs.findIndex((item) => item.id === row.id) === index)
  const price = unique.reduce((sum, row) => sum + (row.adult_price_idr ?? 0) * input.travelers, 0)
  return { price, departures: unique }
}

function priceNote(land: { source: string | null; catalog: boolean; halfRate: boolean }, boatIdr: number) {
  const parts: string[] = []
  if (land.source && land.catalog) parts.push(`Harga darat memakai paket ${land.source}.`)
  else if (land.source && land.halfRate) {
    parts.push(`Harga darat indikasi 60% dari paket ${land.source} karena durasi setengah hari. Bukan paket yang bisa dipesan.`)
  } else if (land.source) parts.push(`Harga darat indikasi dari paket ${land.source}, bukan paket yang bisa dipesan.`)
  if (boatIdr > 0) parts.push("Tiket boat dihitung dari harga dewasa pada jadwal yang terbit.")
  const note = parts.join(" ").slice(0, 200)
  return note || "Belum ada harga katalog untuk rute ini."
}

export function buildAiOffer(input: OfferInput): BuiltOffer {
  const hourMatch = input.interests.match(/(\d{1,2})\s*(jam|hours|hour)/i)
  const hours = hourMatch ? Math.min(10, Math.max(1, Number(hourMatch[1]))) : null
  const budgetMinutes = (hours ?? 8) * 60
  const halfDay = input.days === 1 && hours != null && hours <= 5
  const region = CITY_REGION[input.destination.trim().toLowerCase()] ?? CITY_REGION[input.origin.trim().toLowerCase()] ?? null
  const named = mentions(`${input.destination} ${input.interests}`)
  const anchor = region ? placeById(REGION_ANCHOR[region] ?? "") : null
  const pool = named.length ? named : anchor ? [anchor] : []
  const startPool = pool.filter((place) => !region || place.region === region)
  const start =
    (anchor
      ? startPool.slice().sort((a, b) => (driveMinutes(anchor, a) ?? 1e9) - (driveMinutes(anchor, b) ?? 1e9))[0]
      : null) ??
    startPool[0] ??
    pool[0] ??
    null
  const route = start ? fitRoute(start, pool, budgetMinutes) : { kept: [], dropped: [] }
  const family = route.kept[0]?.family ?? anchor?.family ?? null
  const land = landQuote(
    input.packages,
    family,
    halfDay,
    input.days,
    route.kept.map((place) => place.name),
  )
  const boat = input.origin === input.destination ? { price: 0, departures: [] } : boatQuote(input)
  return {
    hours,
    budgetMinutes,
    kept: route.kept,
    dropped: route.dropped,
    boatIdr: boat.price,
    landIdr: land.price,
    totalIdr: boat.price + land.price,
    priceNote: priceNote(land, boat.price),
    catalogLand: land.catalog,
    departures: boat.departures,
  }
}

export function offerPlan(input: OfferInput, offer: BuiltOffer) {
  const names = offer.kept.map((place) => place.name)
  const where = names.join(", ") || input.destination
  const span = offer.hours ? `${offer.hours} jam` : `${input.days} hari`
  const days = Array.from({ length: input.days }, (_, index) => {
    const day = index + 1
    const here = names[Math.min(index, Math.max(names.length - 1, 0))] || input.destination
    return {
      day,
      title: day === 1 ? `Di ${here}` : `Tetap di sekitar ${names[0] || input.destination}`,
      activities:
        day === 1
          ? [
              (names.length ? `Kunjungan yang muat: ${where}.` : `Fokus di ${input.destination}.`).slice(0, 200),
              "Sisakan waktu kembali, jangan menambah titik di luar jalur ini.",
            ]
          : [
              `Hari ini tetap di koridor ${names[0] || input.destination}.`.slice(0, 200),
              "Titik yang terlalu jauh tidak dimasukkan.",
            ],
      boat_tip: day === 1 && offer.boatIdr > 0 ? "Tiket boat dipesan dari jadwal yang terbit, terpisah dari harga darat." : null,
      suggested_departure_id: day === 1 ? (offer.departures[0]?.id ?? null) : null,
    }
  })
  const notes = [offer.priceNote, ...offer.dropped.map((item) => item.reason), "Ini bukan voucher."]
    .map((note) => note.slice(0, 200))
    .filter((note) => note.length >= 2)
    .slice(0, 5)
  return {
    title: `${span} ${where}`.slice(0, 120),
    summary: offer.catalogLand
      ? `Rute ${where} disusun dari katalog dan waktu tempuh mobil. Harga mengikuti paket yang terbit.`
      : `Rute ${where} mengikuti waktu tempuh mobil. Harga darat adalah indikasi dari paket terdekat, bukan barang yang bisa dipesan.`,
    duration_label: span.slice(0, 60),
    estimated_total_idr: offer.totalIdr,
    highlights: [where.slice(0, 120), `${input.travelers} penumpang`, offer.boatIdr > 0 ? "Termasuk tiket boat terbit" : "Tanpa tiket boat"].slice(0, 4),
    days,
    booking_notes: notes.length ? notes : ["Ini bukan voucher."],
  }
}

export function textMentionsDropped(
  plan: { title: string; summary: string; highlights: string[]; days: Array<{ title: string; activities: string[]; boat_tip?: string | null }> },
  dropped: Array<{ name: string }>,
) {
  const blob = [plan.title, plan.summary, ...plan.highlights, ...plan.days.flatMap((day) => [day.title, ...day.activities, day.boat_tip ?? ""])]
    .join("\n")
    .toLowerCase()
  return dropped.some((item) => {
    const name = item.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    return new RegExp(`(^|[^a-z])${name}([^a-z]|$)`, "i").test(blob)
  })
}
