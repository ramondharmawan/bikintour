export const PHOTO_LIMIT_MB = 25
export const VIDEO_LIMIT_MB = 50
export const mediaTypes: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm" }
export function matchesMedia(bytes: Uint8Array, type: string) {
  const starts = (...v: number[]) => v.every((x, i) => bytes[i] === x)
  const text = (start: number, length: number) => String.fromCharCode(...bytes.slice(start, start + length))
  switch (type) {
    case "image/jpeg": return starts(0xff, 0xd8, 0xff)
    case "image/png": return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
    case "image/gif": return text(0, 6) === "GIF87a" || text(0, 6) === "GIF89a"
    case "image/webp": return text(0, 4) === "RIFF" && text(8, 4) === "WEBP"
    case "video/mp4": return text(4, 4) === "ftyp"
    case "video/webm": return starts(0x1a, 0x45, 0xdf, 0xa3)
    default: return false
  }
}
export function youtubeId(value: string) {
  if (!value.trim()) return null
  try {
    const url = new URL(value)
    if (url.protocol !== "https:") return undefined
    const host = url.hostname.toLowerCase()
    let id: string | null = null
    if (host === "youtu.be") id = url.pathname.slice(1)
    else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
      if (url.pathname === "/watch") id = url.searchParams.get("v")
      else id = /^\/(?:embed|shorts)\/([^/]+)$/.exec(url.pathname)?.[1] ?? null
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : undefined
  } catch { return undefined }
}
