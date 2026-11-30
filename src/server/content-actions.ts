"use server"

import { mediaKind, validateBlogDocument, type BlogAsset } from "@/lib/blog-document"
import { mediaTypes, matchesMedia, youtubeId, PHOTO_LIMIT_MB, VIDEO_LIMIT_MB } from "@/lib/content-validation"
import { supabaseEnv } from "@/lib/supabase/server"
import { go, message, requireCsrf, requirePlatformStaff, safeUuid } from "@/server/helpers"

function link(value: FormDataEntryValue | null) {
  const text = String(value || "").trim()
  if (!text) return null
  try { const url = new URL(text); return ["http:", "https:"].includes(url.protocol) ? url.href : undefined } catch { return undefined }
}

function contentPage(form: FormData) {
  const page = String(form.get("page") || "")
  return page === "/admin/blog" || page === "/admin/paket" ? page : "/admin/galeri"
}

export async function prepareContentUpload(form: FormData) {
  const page = contentPage(form)
  await requireCsrf(form, page)
  const { supabase, user } = await requirePlatformStaff(page)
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

type StaffClient = Awaited<ReturnType<typeof requirePlatformStaff>>["supabase"]

async function uploadedMedia(form: FormData, supabase: StaffClient, userId: string, explicitPath?: string) {
  const path = explicitPath ?? String(form.get("media_path") || "")
  if (!path) return null
  const prefix = `${userId}-`
  const match = /^([0-9a-f-]{36})-([0-9a-f-]{36})\.(jpg|png|webp|gif|mp4|webm)$/i.exec(path)
  if (!match || !path.startsWith(prefix) || !safeUuid(match[2])) throw new Error("Berkas unggahan tidak valid.")
  const type = Object.entries(mediaTypes).find(([, ext]) => ext === match[3].toLowerCase())?.[0]
  if (!type) throw new Error("Jenis file tidak valid.")
  const { data: info, error } = await supabase.storage.from("content-media").info(path)
  const size = Number(info?.size)
  if (error || !info || !Number.isSafeInteger(size) || size <= 0 || size > (type.startsWith("image/") ? PHOTO_LIMIT_MB : VIDEO_LIMIT_MB) * 1024 * 1024) throw new Error("Ukuran atau informasi berkas tidak valid.")
  const { data: signed, error: signError } = await supabase.storage.from("content-media").createSignedUrl(path, 60)
  if (signError || !signed) throw new Error("Berkas unggahan tidak dapat diperiksa.")
  const response = await fetch(signed.signedUrl, { headers: { Range: "bytes=0-31" }, cache: "no-store" })
  if (!response.ok || !response.body) throw new Error("Berkas unggahan tidak dapat diperiksa.")
  const reader = response.body.getReader()
  const first = await reader.read()
  await reader.cancel()
  if (!first.value || !matchesMedia(first.value, type)) {
    await supabase.storage.from("content-media").remove([path])
    throw new Error("Isi berkas tidak sesuai jenisnya.")
  }
  return { path, kind: type.startsWith("image/") ? "photo" as const : "video" as const }
}

async function referencedPaths(supabase: StaffClient, paths: string[]) {
  if (!paths.length) return { gallery: new Map<string, string>(), blog: new Set<string>(), packages: new Set<string>() }
  const [gallery, covers, legacy, assets, packageCovers, packageMedia] = await Promise.all([
    supabase.from("gallery_items").select("media_path,media_kind").in("media_path", paths),
    supabase.from("blog_posts").select("cover_path").in("cover_path", paths),
    supabase.from("blog_posts").select("media_path").in("media_path", paths),
    supabase.from("blog_post_assets").select("path").in("path", paths),
    supabase.from("tour_packages").select("cover_path").in("cover_path", paths),
    supabase.from("tour_package_media").select("path").in("path", paths),
  ])
  if (gallery.error || covers.error || legacy.error || assets.error || packageCovers.error || packageMedia.error) throw new Error("Media tidak dapat diperiksa.")
  const galleryMap = new Map<string, string>()
  for (const row of gallery.data ?? []) if (row.media_path && row.media_kind) galleryMap.set(row.media_path, row.media_kind)
  const blog = new Set<string>()
  for (const row of covers.data ?? []) if (row.cover_path) blog.add(row.cover_path)
  for (const row of legacy.data ?? []) if (row.media_path) blog.add(row.media_path)
  for (const row of assets.data ?? []) if (row.path) blog.add(row.path)
  const packages = new Set<string>()
  for (const row of packageCovers.data ?? []) if (row.cover_path) packages.add(row.cover_path)
  for (const row of packageMedia.data ?? []) if (row.path) packages.add(row.path)
  return { gallery: galleryMap, blog, packages }
}

export async function saveGallery(form: FormData) {
  const page = "/admin/galeri"
  await requireCsrf(form, page)
  const { supabase, user } = await requirePlatformStaff(page)
  const title = String(form.get("title") || "").trim().slice(0, 160)
  const url = link(form.get("link_url"))
  const youtube = youtubeId(String(form.get("youtube_url") || ""))
  if (!title || url === undefined || youtube === undefined) go(page, "Isi judul dan artikel, serta gunakan tautan dan URL YouTube yang valid.")
  if (youtube && form.get("media_path")) go(page, "Pilih unggahan atau video YouTube, bukan keduanya.")
  let media: { path: string; kind: string } | null = null
  try {
    media = await uploadedMedia(form, supabase, user.id)
  } catch (error) {
    go(page, error instanceof Error ? error.message : "Berkas unggahan tidak valid.")
  }
  if (!media && !youtube) go(page, "Pilih foto, video, atau tautan YouTube.")
  const { error } = await supabase.from("gallery_items").insert({ title, link_url: url, media_path: media?.path ?? null, media_kind: youtube ? "video" : media?.kind ?? null, youtube_id: youtube, is_published: form.get("is_published") === "on" })
  if (error) { if (media) await supabase.storage.from("content-media").remove([media.path]); go(page, message(error)) }
  go(page, undefined, "Media galeri berhasil disimpan.")
}

export async function saveBlog(form: FormData) {
  const page = "/admin/blog"
  await requireCsrf(form, page)
  const { supabase, user } = await requirePlatformStaff(page)
  const fresh: string[] = []
  const fail = async (text: string): Promise<never> => {
    if (fresh.length) await supabase.storage.from("content-media").remove([...new Set(fresh)])
    go(page, text)
  }
  const title = String(form.get("title") || "").trim().slice(0, 160)
  const url = link(form.get("link_url"))
  const cover = String(form.get("cover_path") || "").trim()
  const raw = String(form.get("body") || "")
  if (!title || url === undefined) return await fail("Isi judul dan artikel, serta gunakan tautan yang valid.")
  if (raw.length > 100000) return await fail("Isi artikel terlalu panjang.")
  let parsed: unknown = null
  try { parsed = JSON.parse(raw) } catch { parsed = null }
  const article = validateBlogDocument(parsed)
  if (!article.ok) return await fail(article.error)
  const wanted = new Map<string, "photo" | "video">()
  if (cover) wanted.set(cover, "photo")
  for (const asset of article.assets) {
    if (!asset.path) continue
    const existing = wanted.get(asset.path)
    if (existing && existing !== asset.kind) return await fail("Jenis berkas tidak sesuai.")
    wanted.set(asset.path, asset.kind)
  }
  let refs: Awaited<ReturnType<typeof referencedPaths>>
  try {
    refs = await referencedPaths(supabase, [...wanted.keys()])
  } catch (error) {
    return await fail(error instanceof Error ? error.message : "Media tidak dapat diperiksa.")
  }
  for (const [path, kind] of wanted) {
    const galleryKind = refs.gallery.get(path)
    if (galleryKind) {
      if (galleryKind !== kind || mediaKind(path) !== kind) return await fail("Jenis berkas tidak sesuai.")
      continue
    }
    if (refs.blog.has(path)) return await fail("Berkas ini hanya ada di artikel lain.")
    try {
      const media = await uploadedMedia(form, supabase, user.id, path)
      if (!media || media.kind !== kind) return await fail("Jenis berkas tidak sesuai.")
      fresh.push(path)
    } catch (error) {
      return await fail(error instanceof Error ? error.message : "Berkas unggahan tidak valid.")
    }
  }
  const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "artikel"}-${crypto.randomUUID().slice(0, 8)}`
  const inserted = await supabase.from("blog_posts").insert({
    title, slug, body: JSON.stringify(article.doc), body_format: "json", cover_path: cover || null, link_url: url,
    media_path: null, media_kind: null, youtube_id: null, is_published: form.get("is_published") === "on",
  }).select("id").single()
  if (inserted.error || !inserted.data) return await fail(message(inserted.error))
  const postId = inserted.data.id
  const rows = article.assets.map((asset: BlogAsset) => ({ post_id: postId, path: asset.path, kind: asset.kind, youtube_id: asset.youtubeId }))
  if (rows.length) {
    const assets = await supabase.from("blog_post_assets").insert(rows)
    if (assets.error) {
      await supabase.from("blog_posts").delete().eq("id", postId)
      return await fail(message(assets.error))
    }
  }
  go(page, undefined, "Artikel berhasil disimpan.")
}

export async function claimContentFiles(form: FormData, supabase: StaffClient, userId: string, wanted: Map<string, "photo" | "video">) {
  const refs = await referencedPaths(supabase, [...wanted.keys()])
  const fresh: string[] = []
  for (const [path, kind] of wanted) {
    const galleryKind = refs.gallery.get(path)
    if (galleryKind) {
      if (galleryKind !== kind || mediaKind(path) !== kind) throw new Error("Jenis berkas tidak sesuai.")
      continue
    }
    if (refs.blog.has(path) || refs.packages.has(path)) throw new Error("Berkas ini hanya ada di konten lain.")
    const media = await uploadedMedia(form, supabase, userId, path)
    if (!media || media.kind !== kind) throw new Error("Jenis berkas tidak sesuai.")
    fresh.push(path)
  }
  return fresh
}

export async function discardBlogUploads(form: FormData) {
  const page = form.get("page") === "/admin/paket" ? "/admin/paket" : "/admin/blog"
  await requireCsrf(form, page)
  const { supabase, user } = await requirePlatformStaff(page)
  const paths = [...new Set(String(form.get("paths") || "").split(",").map((item) => item.trim()).filter(Boolean))]
  if (!paths.length || paths.length > 21) return
  try {
    const refs = await referencedPaths(supabase, paths)
    const removable = paths.filter((path) => path.startsWith(`${user.id}-`) && !refs.gallery.has(path) && !refs.blog.has(path) && !refs.packages.has(path))
    if (removable.length) await supabase.storage.from("content-media").remove(removable)
  } catch { return }
}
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
