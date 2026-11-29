import { getI18n } from "@/i18n/get-locale"
import { googleMapsUrl, googlePlaceId, googleWriteUrl, stars } from "@/lib/reviews"
import { whenWita } from "@/lib/format"
import { createClient } from "@/lib/supabase/server"

type Review = {
  id: string
  rating: number
  body: string
  author_name: string
  route_label: string
  reply_body: string | null
  reply_at: string | null
  created_at: string
  google_place_id: string | null
}

export async function PublicReviews({
  operatorId,
  packageId,
  kind,
}: {
  operatorId?: string | null
  packageId?: string | null
  kind?: "ai_tour"
}) {
  const supabase = await createClient()
  let query = supabase
    .from("public_trip_reviews")
    .select("id, rating, body, author_name, route_label, reply_body, reply_at, created_at, google_place_id")
    .order("created_at", { ascending: false })
    .limit(8)
  if (packageId) query = query.eq("tour_package_id", packageId)
  else if (kind) query = query.eq("kind", kind)
  else if (operatorId) query = query.eq("operator_id", operatorId).eq("kind", "boat")
  else return null
  const { data, error } = await query
  if (error) return null
  const reviews = (data ?? []) as Review[]
  let place = googlePlaceId(reviews.find((review) => review.google_place_id)?.google_place_id)
  if (place === undefined) place = null
  if (!place && operatorId) {
    const link = await supabase.from("public_operator_links").select("google_place_id").eq("id", operatorId).maybeSingle()
    if (!link.error) {
      const parsed = googlePlaceId(link.data?.google_place_id)
      place = parsed || null
    }
  }
  if (!reviews.length && !place) return null
  const ids = reviews.map((review) => review.id)
  const photoRes = ids.length
    ? await supabase.from("public_trip_review_photos").select("id, review_id").in("review_id", ids)
    : { data: [] }
  const photos = new Map<string, string[]>()
  for (const photo of photoRes.data ?? []) {
    const list = photos.get(photo.review_id) ?? []
    list.push(photo.id)
    photos.set(photo.review_id, list)
  }
  const { dict } = await getI18n()
  const copy = dict.reviews
  const average = reviews.length
    ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1)
    : null
  return (
    <section className="space-y-3">
      <h2 className="font-display text-2xl">{copy.title}</h2>
      {average ? (
        <p className="text-sm text-muted-foreground">
          {copy.average.replace("{score}", average).replace("{count}", String(reviews.length))}
        </p>
      ) : null}
      {place ? (
        <p className="flex flex-wrap gap-3 text-sm">
          <a className="underline" href={googleWriteUrl(place)} target="_blank" rel="noopener noreferrer">
            {copy.googleWrite}
          </a>
          <a className="underline" href={googleMapsUrl(place)} target="_blank" rel="noopener noreferrer">
            {copy.googleView}
          </a>
        </p>
      ) : null}
      {reviews.map((review) => (
        <article key={review.id} className="rounded-2xl border bg-card p-4 text-sm">
          <p className="font-medium">
            <span aria-hidden="true">{stars(review.rating)}</span>{" "}
            <span className="sr-only">{review.rating}/5</span>
            {review.author_name}
          </p>
          <p className="text-xs text-muted-foreground">
            {review.route_label} · {whenWita(review.created_at)}
          </p>
          <p className="mt-2 whitespace-pre-wrap">{review.body}</p>
          {(photos.get(review.id) ?? []).length ? (
            <div className="mt-3 flex gap-2">
              {(photos.get(review.id) ?? []).map((id) => (
                // eslint-disable-next-line @next/next/no-img-element -- berkas ulasan lewat route sendiri
                <img
                  key={id}
                  src={`/api/review-photo/${id}`}
                  alt={copy.photo}
                  width={160}
                  height={120}
                  className="h-24 w-32 rounded-lg object-cover"
                />
              ))}
            </div>
          ) : null}
          {review.reply_body ? (
            <p className="mt-3 rounded-xl bg-muted px-3 py-2">
              <span className="font-medium">{copy.reply}</span>
              {review.reply_at ? ` · ${whenWita(review.reply_at)}` : ""}
              <span className="mt-1 block whitespace-pre-wrap">{review.reply_body}</span>
            </p>
          ) : null}
        </article>
      ))}
    </section>
  )
}
