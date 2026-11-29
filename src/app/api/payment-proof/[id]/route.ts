import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" }

/** Bukti transfer hanya untuk staf platform. Disajikan tanpa cache. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) return new Response(null, { status: 404 })
  const supabase = await createClient()
  const { data: staff } = await supabase.rpc("is_platform_staff")
  if (!staff) return new Response(null, { status: 404 })
  // RLS: staf boleh membaca semua checkout_payments.
  const { data: payment } = await supabase.from("checkout_payments").select("proof_path").eq("id", id).maybeSingle()
  const path = payment?.proof_path
  const ext = path?.split(".").pop()?.toLowerCase() ?? ""
  if (!path || !TYPES[ext]) return new Response(null, { status: 404 })
  const { data, error } = await createAdminClient().storage.from("payment-proofs").download(path)
  if (error || !data) return new Response(null, { status: 404 })
  return new Response(data, {
    headers: {
      "Content-Type": TYPES[ext],
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  })
}
