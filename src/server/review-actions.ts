"use server"

import { matchesMedia } from "@/lib/content-validation"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  enforceRateLimit,
  go,
  message,
  requireCsrf,
  requireOperatorAccess,
  requirePlatformAdmin,
  requireSignedIn,
  safeUuid,
} from "@/server/helpers"

const PHOTO_TYPES = [
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
] as const
const PHOTO_LIMIT = 2 * 1024 * 1024

async function readPhotos(form: FormData, back: string) {
  const files = form.getAll("photos").filter((item): item is File => item instanceof File && item.size > 0)
  if (files.length > 3) go(back, "Maksimal 3 foto.")
  const prepared: Array<{ bytes: Uint8Array; type: string; ext: string }> = []
  for (const file of files) {
    if (file.size > PHOTO_LIMIT) go(back, "Setiap foto maksimal 2 MB.")
    const bytes = new Uint8Array(await file.arrayBuffer())
    const match = PHOTO_TYPES.find(([type]) => matchesMedia(bytes.subarray(0, 32), type))
    if (!match) go(back, "Foto harus JPEG, PNG, atau WebP.")
    prepared.push({ bytes, type: match[0], ext: match[1] })
  }
  return prepared
}

export async function submitTripReview(form: FormData) {
  const bookingId = safeUuid(form.get("booking_id")) || null
  const orderId = safeUuid(form.get("order_id")) || null
  const back = bookingId ? `/akun/pesanan/${bookingId}` : orderId ? `/akun/order/${orderId}` : "/akun"
  await requireCsrf(form, back)
  if (Boolean(bookingId) === Boolean(orderId)) go(back, "Pilih satu pesanan.")
  const rating = Number(form.get("rating"))
  const body = String(form.get("body") || "").trim()
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) go(back, "Nilai 1 sampai 5.")
  if (body.length < 20 || body.length > 600) go(back, "Ulasan 20 sampai 600 karakter.")
  const { supabase, user } = await requireSignedIn(back)
  const limit = await enforceRateLimit(supabase, `review:user:${user.id}`, 8, 3600)
  if (!limit.ok) go(back, limit.error)
  const photos = await readPhotos(form, back)
  const { data: reviewId, error } = await supabase.rpc("submit_trip_review", {
    p_booking: bookingId,
    p_order: orderId,
    p_rating: rating,
    p_body: body,
  })
  if (error || !reviewId) go(back, message(error))
  let failed = 0
  if (photos.length) {
    const admin = createAdminClient()
    for (const photo of photos) {
      const path = `${reviewId}/${crypto.randomUUID()}.${photo.ext}`
      const uploaded = await admin.storage.from("review-photos").upload(path, photo.bytes, {
        contentType: photo.type,
        cacheControl: "300",
        upsert: false,
      })
      if (uploaded.error) {
        failed += 1
        continue
      }
      const attached = await supabase.rpc("attach_trip_review_photo", { p_review: reviewId, p_path: path })
      if (attached.error) {
        failed += 1
        await admin.storage.from("review-photos").remove([path])
      }
    }
  }
  go(back, undefined, failed ? "Ulasan tersimpan, tetapi sebagian foto gagal diunggah." : "Ulasan tersimpan.")
}

export async function replyTripReview(form: FormData) {
  await requireCsrf(form, "/operator/ulasan")
  const reviewId = safeUuid(form.get("review_id"))
  if (!reviewId) go("/operator/ulasan", "Ulasan tidak valid.")
  const { supabase: probe } = await requireSignedIn("/operator/ulasan")
  const { data: review } = await probe.from("trip_reviews").select("operator_id").eq("id", reviewId).maybeSingle()
  if (!review?.operator_id) go("/operator/ulasan", "Ulasan tidak ditemukan.")
  const { supabase, user } = await requireOperatorAccess("/operator/ulasan", review.operator_id, "orders")
  const limit = await enforceRateLimit(supabase, `review-reply:${user.id}`, 30, 3600)
  if (!limit.ok) go("/operator/ulasan", limit.error)
  const { error } = await supabase.rpc("reply_trip_review", {
    p_review: reviewId,
    p_body: String(form.get("body") || "").trim().slice(0, 600),
  })
  if (error) go("/operator/ulasan", message(error))
  go("/operator/ulasan", undefined, "Balasan tersimpan.")
}

export async function setTripReviewStatus(form: FormData) {
  await requireCsrf(form, "/admin/ulasan")
  const { supabase } = await requirePlatformAdmin("/admin/ulasan")
  const reviewId = safeUuid(form.get("review_id"))
  const status = form.get("status") === "hidden" ? "hidden" : "published"
  if (!reviewId) go("/admin/ulasan", "Ulasan tidak valid.")
  const { error } = await supabase.rpc("set_trip_review_status", { p_review: reviewId, p_status: status })
  if (error) go("/admin/ulasan", message(error))
  go("/admin/ulasan", undefined, status === "hidden" ? "Ulasan disembunyikan." : "Ulasan ditampilkan.")
}
