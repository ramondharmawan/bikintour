const PLACE_ID = /^[A-Za-z0-9_-]{10,200}$/

export function googlePlaceId(value: unknown) {
  const raw = String(value ?? "").trim()
  if (!raw) return null
  return PLACE_ID.test(raw) ? raw : undefined
}

export function googleWriteUrl(placeId: string) {
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`
}

export function googleMapsUrl(placeId: string) {
  return `https://www.google.com/maps/search/?api=1&query_place_id=${encodeURIComponent(placeId)}`
}

export function boatReviewOpen(status: string, paymentStatus: string, departAt: string | null | undefined) {
  if (status !== "paid" || paymentStatus !== "paid" || !departAt) return false
  return new Date(departAt).getTime() < Date.now()
}

export function orderReviewOpen(kind: string, status: string, travelDate: string | null | undefined) {
  if (kind !== "tour_package" && kind !== "ai_tour") return false
  if (status !== "deposit_paid" && status !== "paid" && status !== "completed") return false
  if (!travelDate) return false
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Makassar" }).format(new Date())
  return travelDate < today
}

export function stars(rating: number) {
  const n = Math.max(0, Math.min(5, Math.round(rating)))
  return "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n)
}

export async function packageReviewScores(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))]
  const scores = new Map<string, { average: string; count: number; stars: string }>()
  if (!unique.length) return scores
  const { createClient } = await import("@/lib/supabase/server")
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("public_trip_reviews")
    .select("tour_package_id, rating")
    .eq("kind", "tour_package")
    .in("tour_package_id", unique)
  if (error || !data) return scores
  const buckets = new Map<string, number[]>()
  for (const row of data as Array<{ tour_package_id: string | null; rating: number }>) {
    if (!row.tour_package_id) continue
    const list = buckets.get(row.tour_package_id) ?? []
    list.push(Number(row.rating))
    buckets.set(row.tour_package_id, list)
  }
  for (const [id, ratings] of buckets) {
    const average = ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length
    scores.set(id, { average: average.toFixed(1), count: ratings.length, stars: stars(average) })
  }
  return scores
}
