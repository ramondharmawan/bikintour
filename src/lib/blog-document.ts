const PATH_RE = /^(?:[0-9a-f-]{36}-)?[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|gif|mp4|webm)$/i
const YOUTUBE_RE = /^[A-Za-z0-9_-]{11}$/
const PHOTO_EXT = new Set(["jpg", "png", "webp", "gif"])
export const BLOG_MEDIA_LIMIT = 20
export const BLOG_BODY_LIMIT = 100_000

export type BlogAsset = { path: string | null; kind: "photo" | "video"; youtubeId: string | null }
export type BlogText = { type: "text"; text: string; marks?: [{ type: "bold" }] }
export type BlogParagraph = { type: "paragraph"; content?: BlogText[] }
export type BlogHeading = { type: "heading"; attrs: { level: 2 }; content?: BlogText[] }
export type BlogImage = { type: "image"; attrs: { path: string } }
export type BlogVideo = { type: "video"; attrs: { path: string } }
export type BlogYoutube = { type: "youtube"; attrs: { id: string } }
export type BlogBlock = BlogParagraph | BlogHeading | BlogImage | BlogVideo | BlogYoutube
export type BlogDoc = { type: "doc"; content: BlogBlock[] }
type Result = { ok: true; doc: BlogDoc; assets: BlogAsset[]; text: string } | { ok: false; error: string }

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}
function only(value: Record<string, unknown>, keys: string[]) {
  return Object.keys(value).every((key) => keys.includes(key))
}
export function mediaKind(path: string) {
  const ext = PATH_RE.exec(path)?.[1]?.toLowerCase()
  if (!ext) return null
  return PHOTO_EXT.has(ext) ? "photo" : "video"
}

function textNode(value: unknown): BlogText | null {
  if (!record(value) || value.type !== "text" || typeof value.text !== "string" || !only(value, ["type", "text", "marks"])) return null
  if (value.marks === undefined) return { type: "text", text: value.text }
  if (!Array.isArray(value.marks) || value.marks.length !== 1) return null
  const mark = value.marks[0]
  if (!record(mark) || !only(mark, ["type"]) || mark.type !== "bold") return null
  return { type: "text", text: value.text, marks: [{ type: "bold" }] }
}

function textBlock(value: unknown): BlogText[] | null {
  if (value === undefined) return []
  if (!Array.isArray(value)) return null
  const content: BlogText[] = []
  for (const item of value) {
    const text = textNode(item)
    if (!text) return null
    content.push(text)
  }
  return content
}

export function validateBlogDocument(input: unknown): Result {
  if (!record(input) || input.type !== "doc" || !Array.isArray(input.content) || !only(input, ["type", "content"])) {
    return { ok: false, error: "Isi artikel tidak valid." }
  }
  const content: BlogBlock[] = []
  const assets: BlogAsset[] = []
  const seen = new Set<string>()
  const parts: string[] = []
  let media = 0
  let hasText = false
  for (const block of input.content) {
    if (!record(block) || typeof block.type !== "string") return { ok: false, error: "Isi artikel tidak valid." }
    if (block.type === "paragraph" || block.type === "heading") {
      if (block.type === "heading" && (!record(block.attrs) || !only(block.attrs, ["level"]) || block.attrs.level !== 2 || !only(block, ["type", "attrs", "content"]))) {
        return { ok: false, error: "Isi artikel tidak valid." }
      }
      if (block.type === "paragraph" && !only(block, ["type", "content"])) return { ok: false, error: "Isi artikel tidak valid." }
      const children = textBlock(block.content)
      if (!children) return { ok: false, error: "Isi artikel tidak valid." }
      const line = children.map((item) => item.text).join("")
      if (line.trim()) hasText = true
      parts.push(line)
      content.push(block.type === "heading" ? { type: "heading", attrs: { level: 2 }, content: children } : { type: "paragraph", content: children })
      continue
    }
    if (block.type !== "image" && block.type !== "video" && block.type !== "youtube") return { ok: false, error: "Isi artikel tidak valid." }
    media += 1
    if (media > BLOG_MEDIA_LIMIT) return { ok: false, error: "Satu artikel paling banyak 20 foto atau video." }
    if (!record(block.attrs) || !only(block, ["type", "attrs"])) return { ok: false, error: "Isi artikel tidak valid." }
    if (block.type === "youtube") {
      if (!only(block.attrs, ["id"]) || typeof block.attrs.id !== "string" || !YOUTUBE_RE.test(block.attrs.id)) return { ok: false, error: "Tautan YouTube tidak valid." }
      const id = block.attrs.id
      content.push({ type: "youtube", attrs: { id } })
      if (!seen.has(`youtube:${id}`)) {
        seen.add(`youtube:${id}`)
        assets.push({ path: null, kind: "video", youtubeId: id })
      }
      continue
    }
    if (!only(block.attrs, ["path"]) || typeof block.attrs.path !== "string") return { ok: false, error: "Isi artikel tidak valid." }
    const kind = mediaKind(block.attrs.path)
    if (!kind || (block.type === "image" && kind !== "photo") || (block.type === "video" && kind !== "video")) return { ok: false, error: "Jenis berkas tidak sesuai." }
    const path = block.attrs.path
    content.push(block.type === "image" ? { type: "image", attrs: { path } } : { type: "video", attrs: { path } })
    if (!seen.has(`path:${path}`)) {
      seen.add(`path:${path}`)
      assets.push({ path, kind, youtubeId: null })
    }
  }
  if (!hasText) return { ok: false, error: "Isi artikel perlu teks." }
  const doc: BlogDoc = { type: "doc", content }
  if (JSON.stringify(doc).length > BLOG_BODY_LIMIT) return { ok: false, error: "Isi artikel terlalu panjang." }
  return { ok: true, doc, assets, text: parts.filter((part) => part.trim()).join("\n") }
}

export function readBlogDocument(body: string, format: string | null) {
  if (format !== "json") return null
  try {
    const result = validateBlogDocument(JSON.parse(body))
    return result.ok ? result.doc : null
  } catch {
    return null
  }
}

export function blogExcerpt(body: string, format: string | null) {
  if (format !== "json") return body
  try {
    const result = validateBlogDocument(JSON.parse(body))
    return result.ok ? result.text : ""
  } catch {
    return ""
  }
}
