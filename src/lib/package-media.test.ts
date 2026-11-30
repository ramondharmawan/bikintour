import assert from "node:assert/strict"
import test from "node:test"
import { parsePackageMedia } from "./package-media.ts"

const photo = "123e4567-e89b-12d3-a456-426614174000-123e4567-e89b-41d3-a456-426614174000.jpg"
const video = "123e4567-e89b-12d3-a456-426614174000-123e4567-e89b-41d3-b456-426614174000.mp4"

test("menerima foto, video, dan YouTube", () => {
  const result = parsePackageMedia([
    { type: "photo", path: photo },
    { type: "video", path: video },
    { type: "youtube", id: "dQw4w9WgXcQ" },
    { type: "photo", path: photo },
  ])
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.items.length, 3)
  assert.equal(result.items[2]?.youtubeId, "dQw4w9WgXcQ")
})

test("menolak jenis yang tidak cocok dan jumlah berlebih", () => {
  assert.equal(parsePackageMedia([{ type: "photo", path: video }]).ok, false)
  assert.equal(parsePackageMedia([{ type: "youtube", id: "pendek" }]).ok, false)
  const many = Array.from({ length: 13 }, () => ({ type: "youtube", id: "dQw4w9WgXcQ" }))
  assert.equal(parsePackageMedia(many).ok, false)
})
