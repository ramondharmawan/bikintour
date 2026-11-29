import { createClient } from "@/lib/supabase/server"
const allowedTypes: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", webm: "video/webm" }
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params
  const match = /^(?:[0-9a-f-]{36}-)?[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|gif|mp4|webm)$/i.exec(name)
  if (!match) return new Response(null, { status: 404 })
  const supabase = await createClient()
  const { data, error } = await supabase.storage.from("content-media").createSignedUrl(name, 60)
  if (error || !data) return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } })
  const range = request.headers.get("range")
  if (range && !/^bytes=\d+-\d*$/.test(range)) return new Response(null, { status: 416 })
  const upstream = await fetch(data.signedUrl, { headers: range ? { Range: range } : {}, cache: "no-store" })
  if (!upstream.ok) return new Response(null, { status: upstream.status })
  const headers = new Headers({ "Content-Type": allowedTypes[match[1].toLowerCase()], "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline", "Cache-Control": "private, no-store", "Accept-Ranges": "bytes" })
  for (const header of ["content-range", "content-length"]) { const value = upstream.headers.get(header); if (value) headers.set(header, value) }
  return new Response(upstream.body, { status: upstream.status, headers })
}
