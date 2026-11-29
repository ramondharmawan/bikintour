"use server"

import { mediaTypes, matchesMedia, youtubeId, PHOTO_LIMIT_MB, VIDEO_LIMIT_MB } from "@/lib/content-validation"
import { supabaseEnv } from "@/lib/supabase/server"
import { go, message, requireCsrf, requirePlatformStaff, safeUuid } from "@/server/helpers"

function link(value: FormDataEntryValue | null) {
  const text = String(value || "").trim()
  if (!text) return null
  try { const url = new URL(text); return ["http:", "https:"].includes(url.protocol) ? url.href : undefined } catch { return undefined }
}

export async function prepareContentUpload(form: FormData) {
  await requireCsrf(form, "/admin/galeri")
  const { supabase, user } = await requirePlatformStaff("/admin/galeri")
  const type = String(form.get("upload_type") || "")
  const size = Number(form.get("upload_size"))
  const ext = mediaTypes[type]
  const limit = type.startsWith("image/") ? PHOTO_LIMIT_MB * 1024 * 1024 : VIDEO_LIMIT_MB * 1024 * 1024
  if (!ext || !Number.isSafeInteger(size) || size <= 0 || size > limit) throw new Error("Jenis atau ukuran file tidak sesuai batas.")
  const env = supabaseEnv()
  if (!env) throw new Error("Konfigurasi penyimpanan belum tersedia.")
  const path = `${user.id}-${crypto.randomUUID()}.${ext}`
  const { data, error } = await supabase.storage.from("content-media").createSignedUploadUrl(path)
  if (error || !data) throw new Error(error?.message || "Gagal menyiapkan unggahan.")
  return { path, token: data.token, endpoint: `${env.url.replace(/\/$/, "")}/storage/v1/upload/resumable`, key: env.key }
}

async function uploadedMedia(form: FormData, supabase: Awaited<ReturnType<typeof requirePlatformStaff>>["supabase"], userId: string, page: string) {
  const path = String(form.get("media_path") || "")
  if (!path) return null
  const prefix = `${userId}-`
  const match = /^([0-9a-f-]{36})-([0-9a-f-]{36})\.(jpg|png|webp|gif|mp4|webm)$/i.exec(path)
  if (!match || !path.startsWith(prefix) || !safeUuid(match[2])) go(page, "Berkas unggahan tidak valid.")
  const type = Object.entries(mediaTypes).find(([, ext]) => ext === match[3].toLowerCase())?.[0]
  if (!type) go(page, "Jenis file tidak valid.")
  const { data: info, error } = await supabase.storage.from("content-media").info(path)
  const size = Number(info?.size)
  if (error || !info || !Number.isSafeInteger(size) || size <= 0 || size > (type.startsWith("image/") ? PHOTO_LIMIT_MB : VIDEO_LIMIT_MB) * 1024 * 1024) go(page, "Ukuran atau informasi berkas tidak valid.")
  const { data: signed, error: signError } = await supabase.storage.from("content-media").createSignedUrl(path, 60)
  if (signError || !signed) go(page, "Berkas unggahan tidak dapat diperiksa.")
  const response = await fetch(signed.signedUrl, { headers: { Range: "bytes=0-31" }, cache: "no-store" })
  if (!response.ok || !response.body) go(page, "Berkas unggahan tidak dapat diperiksa.")
  const reader = response.body.getReader()
  const first = await reader.read()
  await reader.cancel()
  if (!first.value || !matchesMedia(first.value, type)) {
    await supabase.storage.from("content-media").remove([path])
    go(page, "Isi berkas tidak sesuai jenisnya.")
  }
  return { path, kind: type.startsWith("image/") ? "photo" : "video" }
}

async function save(form: FormData, blog: boolean) {
  const page = blog ? "/admin/blog" : "/admin/galeri"
  await requireCsrf(form, page)
  const { supabase, user } = await requirePlatformStaff(page)
  const title = String(form.get("title") || "").trim().slice(0, 160)
  const body = String(form.get("body") || "").trim().slice(0, 30000)
  const url = link(form.get("link_url"))
  const youtube = youtubeId(String(form.get("youtube_url") || ""))
  if (!title || (blog && !body) || url === undefined || youtube === undefined) go(page, "Isi judul dan artikel, serta gunakan tautan dan URL YouTube yang valid.")
  if (youtube && form.get("media_path")) go(page, "Pilih unggahan atau video YouTube, bukan keduanya.")
  const media = await uploadedMedia(form, supabase, user.id, page)
  if (!blog && !media && !youtube) go(page, "Pilih foto, video, atau tautan YouTube.")
  const base = { title, link_url: url, media_path: media?.path ?? null, media_kind: youtube ? "video" : media?.kind ?? null, youtube_id: youtube, is_published: form.get("is_published") === "on" }
  const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "artikel"}-${crypto.randomUUID().slice(0, 8)}`
  const result = blog ? await supabase.from("blog_posts").insert({ ...base, body, slug }) : await supabase.from("gallery_items").insert(base)
  const { error } = result
  if (error) { if (media) await supabase.storage.from("content-media").remove([media.path]); go(page, message(error)) }
  go(page, undefined, blog ? "Artikel berhasil disimpan." : "Media galeri berhasil disimpan.")
}
export async function saveBlog(form: FormData) { return save(form, true) }
export async function saveGallery(form: FormData) { return save(form, false) }
export async function setContentVisibility(form: FormData) {
  const type = String(form.get("type"))
  const table = type === "blog" ? "blog_posts" : type === "gallery" ? "gallery_items" : null
  const page = type === "blog" ? "/admin/blog" : "/admin/galeri"
  await requireCsrf(form, page)
  const { supabase } = await requirePlatformStaff(page)
  const id = safeUuid(form.get("id"))
  if (!id || !table) go(page, "Konten tidak valid.")
  const { error } = await supabase.from(table).update({ is_published: form.get("publish") === "yes" }).eq("id", id)
  if (error) go(page, message(error))
  go(page, undefined, "Status konten diperbarui.")
}
