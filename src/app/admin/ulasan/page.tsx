import { CsrfField } from "@/components/csrf-field"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { stars } from "@/lib/reviews"
import { whenWita } from "@/lib/format"
import { requirePlatform } from "@/lib/session"
import { setTripReviewStatus } from "@/server/review-actions"

export const dynamic = "force-dynamic"

const kindLabel: Record<string, string> = {
  boat: "Tiket boat",
  tour_package: "Paket tour",
  ai_tour: "Paket AI",
}

export default async function AdminReviews({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform(true)
  const { data } = await supabase
    .from("trip_reviews")
    .select("id, kind, rating, body, author_name, route_label, status, reply_body, created_at")
    .order("created_at", { ascending: false })
    .limit(40)
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Ulasan</h1>
      <Flash error={query.error} ok={query.ok} />
      {(data ?? []).length === 0 ? <p className="text-sm">Belum ada ulasan.</p> : null}
      {(data ?? []).map((review) => (
        <article key={review.id} className="space-y-2 rounded-2xl border bg-card p-4 text-sm">
          <p className="font-medium">
            <span aria-hidden="true">{stars(review.rating)}</span> {review.author_name} · {kindLabel[review.kind] ?? review.kind}
          </p>
          <p className="text-xs text-muted-foreground">{review.route_label} · {whenWita(review.created_at)} · {review.status === "hidden" ? "disembunyikan" : "tampil"}</p>
          <p className="whitespace-pre-wrap">{review.body}</p>
          {review.reply_body ? <p className="whitespace-pre-wrap text-muted-foreground">Balasan: {review.reply_body}</p> : null}
          <form action={setTripReviewStatus}>
            <CsrfField />
            <input type="hidden" name="review_id" value={review.id} />
            <input type="hidden" name="status" value={review.status === "hidden" ? "published" : "hidden"} />
            <Button type="submit" size="sm" variant="outline">{review.status === "hidden" ? "Tampilkan" : "Sembunyikan"}</Button>
          </form>
        </article>
      ))}
    </div>
  )
}
