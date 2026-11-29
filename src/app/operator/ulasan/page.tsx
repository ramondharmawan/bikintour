import { CsrfField } from "@/components/csrf-field"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { stars } from "@/lib/reviews"
import { whenWita } from "@/lib/format"
import { can, requireOperator } from "@/lib/session"
import { replyTripReview } from "@/server/review-actions"

export const dynamic = "force-dynamic"

export default async function OperatorReviews({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, operatorId, membership, asPlatform } = await requireOperator()
  if (!can(membership, "orders", asPlatform)) return <p>Izin pesanan diperlukan untuk membalas ulasan.</p>
  const { data } = await supabase
    .from("trip_reviews")
    .select("id, rating, body, author_name, route_label, status, reply_body, created_at")
    .eq("operator_id", operatorId)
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
            <span aria-hidden="true">{stars(review.rating)}</span> {review.author_name} · {review.route_label}
          </p>
          <p className="text-xs text-muted-foreground">{whenWita(review.created_at)} · {review.status === "hidden" ? "disembunyikan" : "tampil"}</p>
          <p className="whitespace-pre-wrap">{review.body}</p>
          {review.reply_body ? <p className="whitespace-pre-wrap text-muted-foreground">Balasan: {review.reply_body}</p> : null}
          <form action={replyTripReview} className="space-y-2">
            <CsrfField />
            <input type="hidden" name="review_id" value={review.id} />
            <Textarea name="body" required minLength={2} maxLength={600} defaultValue={review.reply_body ?? ""} rows={3} />
            <Button type="submit" size="sm" variant="outline">{review.reply_body ? "Perbarui balasan" : "Balas"}</Button>
          </form>
        </article>
      ))}
    </div>
  )
}
