import assert from "node:assert/strict"
import test from "node:test"
import { blogExcerpt, validateBlogDocument } from "./blog-document.ts"

const photo = "123e4567-e89b-12d3-a456-426614174000-123e4567-e89b-41d3-a456-426614174000.jpg"
const video = "123e4567-e89b-12d3-a456-426614174000-123e4567-e89b-41d3-b456-426614174000.mp4"

function doc(content: unknown[]) {
  return { type: "doc", content }
}

test("menerima teks tebal, judul, foto, video, dan YouTube", () => {
  const result = validateBlogDocument(doc([
    { type: "paragraph", content: [{ type: "text", text: "Pagi " }, { type: "text", text: "cerah", marks: [{ type: "bold" }] }] },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Perjalanan" }] },
    { type: "image", attrs: { path: photo } },
    { type: "video", attrs: { path: video } },
    { type: "youtube", attrs: { id: "dQw4w9WgXcQ" } },
  ]))
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.assets, [
    { path: photo, kind: "photo", youtubeId: null },
    { path: video, kind: "video", youtubeId: null },
    { path: null, kind: "video", youtubeId: "dQw4w9WgXcQ" },
  ])
  assert.match(result.text, /Pagi cerah/)
  assert.match(result.text, /Perjalanan/)
})

test("path yang sama hanya menghasilkan satu aset", () => {
  const result = validateBlogDocument(doc([
    { type: "paragraph", content: [{ type: "text", text: "Satu foto dua kali" }] },
    { type: "image", attrs: { path: photo } },
    { type: "image", attrs: { path: photo } },
  ]))
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.assets.length, 1)
})

test("menolak dokumen tanpa teks, simpul asing, judul salah, dan sisipan berlebih", () => {
  assert.equal(validateBlogDocument(doc([{ type: "image", attrs: { path: photo } }])).ok, false)
  assert.equal(validateBlogDocument(doc([{ type: "paragraph", content: [{ type: "text", text: "Halo", marks: [{ type: "italic" }] }] }])).ok, false)
  assert.equal(validateBlogDocument(doc([{ type: "paragraph", content: [{ type: "text", text: "<script>" }] }, { type: "script" }])).ok, false)
  assert.equal(validateBlogDocument(doc([{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Besar" }] }])).ok, false)
  const many = [{ type: "paragraph", content: [{ type: "text", text: "Teks" }] }]
  for (let i = 0; i < 21; i++) many.push({ type: "youtube", attrs: { id: "dQw4w9WgXcQ" } } as never)
  assert.equal(validateBlogDocument(doc(many)).ok, false)
  assert.equal(validateBlogDocument(doc([{ type: "image", attrs: { path: "https://evil.test/a.jpg" } }, { type: "paragraph", content: [{ type: "text", text: "Teks" }] }])).ok, false)
})

test("cuplikan JSON bukan dokumen mentah", () => {
  const body = JSON.stringify(doc([{ type: "paragraph", content: [{ type: "text", text: "Cerita perjalanan" }] }]))
  assert.equal(blogExcerpt(body, "json"), "Cerita perjalanan")
  assert.equal(blogExcerpt("Teks lama", "plain"), "Teks lama")
  assert.equal(blogExcerpt("{bukan", "json"), "")
})
