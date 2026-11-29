import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" }

async function send(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? ""
  if (!TYPES[ext]) return new Response(null, { status: 404 })
  const { data, error } = await createAdminClient().storage.from("review-photos").download(path)
  if (error || !data) return new Response(null, { status: 404 })
  return new Response(data, {
    headers: {
      "Content-Type": TYPES[ext],
      "Content-Disposition": "inline",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  })
}

/** Foto ulasan yang tampil, atau milik pemesan/operator yang sedang masuk. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) return new Response(null, { status: 404 })
  const supabase = await createClient()
  const own = await supabase.from("trip_review_photos").select("path").eq("id", id).maybeSingle()
  if (own.data?.path) return send(own.data.path)
  const admin = createAdminClient()
  const photo = await admin.from("trip_review_photos").select("path, review_id").eq("id", id).maybeSingle()
  if (!photo.data?.path) return new Response(null, { status: 404 })
  const review = await admin.from("trip_reviews").select("status").eq("id", photo.data.review_id).maybeSingle()
  if (review.data?.status !== "published") return new Response(null, { status: 404 })
  return send(photo.data.path)
}
