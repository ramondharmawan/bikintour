import { CsrfField } from "@/components/csrf-field"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { googleMapsUrl, googlePlaceId, googleWriteUrl, stars } from "@/lib/reviews"
import { whenWita } from "@/lib/format"
import { submitTripReview } from "@/server/review-actions"

type OwnReview = {
  id: string
  rating: number
  body: string
  status: string
  reply_body: string | null
  reply_at: string | null
  created_at: string
}

export function ReviewBox({
  bookingId,
  orderId,
  open,
  review,
  photoIds,
  placeId,
}: {
  bookingId?: string
  orderId?: string
  open: boolean
  review: OwnReview | null
  photoIds: string[]
  placeId?: string | null
}) {
  const place = googlePlaceId(placeId) || null
  if (!review && !open) return null
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <h2 className="font-display text-2xl">Ulasan perjalanan</h2>
      {review ? (
        <div className="text-sm">
          <p className="font-medium">
            <span aria-hidden="true">{stars(review.rating)}</span> {review.rating}/5
          </p>
          <p className="text-xs text-muted-foreground">{whenWita(review.created_at)}</p>
          <p className="mt-2 whitespace-pre-wrap">{review.body}</p>
          {review.status === "hidden" ? <p className="mt-2 text-muted-foreground">Ulasan ini disembunyikan admin.</p> : null}
          {photoIds.length ? (
            <div className="mt-3 flex gap-2">
              {photoIds.map((id) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={id} src={`/api/review-photo/${id}`} alt="Foto ulasan" width={160} height={120} className="h-24 w-32 rounded-lg object-cover" />
              ))}
            </div>
          ) : null}
          {review.reply_body ? (
            <p className="mt-3 rounded-xl bg-muted px-3 py-2">
              <span className="font-medium">Balasan operator</span>
              {review.reply_at ? ` · ${whenWita(review.reply_at)}` : ""}
              <span className="mt-1 block whitespace-pre-wrap">{review.reply_body}</span>
            </p>
          ) : null}
        </div>
      ) : (
        <form action={submitTripReview} className="space-y-3">
          <CsrfField />
          {bookingId ? <input type="hidden" name="booking_id" value={bookingId} /> : null}
          {orderId ? <input type="hidden" name="order_id" value={orderId} /> : null}
          <fieldset className="flex flex-wrap gap-3 text-sm">
            <legend className="mb-1 text-sm font-medium">Nilai</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="flex items-center gap-1">
                <input type="radio" name="rating" value={n} required /> {n}
              </label>
            ))}
          </fieldset>
          <div>
            <Label htmlFor="review_body">Catatan</Label>
            <Textarea id="review_body" name="body" required minLength={20} maxLength={600} rows={4} placeholder="Ceritakan perjalanan, minimal 20 karakter." />
          </div>
          <div>
            <Label htmlFor="review_photos">Foto</Label>
            <input id="review_photos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple className="mt-1 block text-sm" />
            <p className="mt-1 text-xs text-muted-foreground">Maksimal 3 foto, masing-masing 2 MB. JPEG, PNG, atau WebP.</p>
          </div>
          <Button type="submit">Kirim ulasan</Button>
        </form>
      )}
      {place ? (
        <p className="flex flex-wrap gap-3 text-sm">
          <a className="underline" href={googleWriteUrl(place)} target="_blank" rel="noopener noreferrer">Tulis juga di Google</a>
          <a className="underline" href={googleMapsUrl(place)} target="_blank" rel="noopener noreferrer">Lihat di Google</a>
        </p>
      ) : null}
    </section>
  )
}
