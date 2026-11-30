const PATH_RE = /^[0-9a-f-]{36}-[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|webm)$/i
const PHOTO_EXT = new Set(["jpg", "png", "webp", "gif"])
const YOUTUBE_RE = /^[A-Za-z0-9_-]{11}$/

function mediaKind(path: string) {
  const ext = PATH_RE.exec(path)?.[1]?.toLowerCase()
  if (!ext) return null
  return PHOTO_EXT.has(ext) ? "photo" : "video"
}
export const PACKAGE_MEDIA_LIMIT = 12
export type PackageMedia = { path: string | null; kind: "photo" | "video"; youtubeId: string | null }
type Result = { ok: true; items: PackageMedia[] } | { ok: false; error: string }

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

export function parsePackageMedia(input: unknown): Result {
  if (!Array.isArray(input)) return { ok: false, error: "Media paket tidak valid." }
  if (input.length > PACKAGE_MEDIA_LIMIT) return { ok: false, error: "Satu paket paling banyak 12 foto atau video." }
  const items: PackageMedia[] = []
  const seen = new Set<string>()
  for (const item of input) {
    if (!record(item)) return { ok: false, error: "Media paket tidak valid." }
    if (item.type === "youtube") {
      if (typeof item.id !== "string" || !YOUTUBE_RE.test(item.id)) return { ok: false, error: "Tautan YouTube tidak valid." }
      if (seen.has(`youtube:${item.id}`)) continue
      seen.add(`youtube:${item.id}`)
      items.push({ path: null, kind: "video", youtubeId: item.id })
      continue
    }
    if (item.type !== "photo" && item.type !== "video") return { ok: false, error: "Media paket tidak valid." }
    if (typeof item.path !== "string") return { ok: false, error: "Media paket tidak valid." }
    const kind = mediaKind(item.path)
    if (!kind || kind !== item.type) return { ok: false, error: "Jenis berkas tidak sesuai." }
    if (seen.has(`path:${item.path}`)) continue
    seen.add(`path:${item.path}`)
    items.push({ path: item.path, kind, youtubeId: null })
  }
  return { ok: true, items }
}
