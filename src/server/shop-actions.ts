"use server"

import { matchesMedia } from "@/lib/content-validation"
import { extractProduct } from "@/lib/product-extract"
import { safeFetch } from "@/lib/safe-fetch"
import { MAX_PRODUCT_IMAGES, type ExtractResult } from "@/lib/shop"
import { enforceRateLimit, go, message, requireCsrf, requirePlatformStaff, safeUuid } from "@/server/helpers"

const PAGE = "/admin/shop"
const IMAGE_LIMIT = 8 * 1024 * 1024
const IMAGE_TYPES: Array<[string, string]> = [["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"], ["image/gif", "gif"]]
const PATH_RE = /^[0-9a-f-]{36}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|gif)$/i

type Staff = Awaited<ReturnType<typeof requirePlatformStaff>>

function text(form: FormData, key: string, max: number) {
  return String(form.get(key) || "").trim().slice(0, max)
}
function httpUrl(value: string) {
  if (!value) return null
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : undefined } catch { return undefined }
}
function amount(value: string) {
  if (!value) return null
  const n = Number(value.replace(/[^\d.]/g, ""))
  return Number.isFinite(n) && n >= 0 && n < 1e12 ? Math.round(n * 100) / 100 : undefined
}

export async function extractProductFromUrl(form: FormData): Promise<ExtractResult> {
  await requireCsrf(form, PAGE)
  const { supabase, user } = await requirePlatformStaff(PAGE)
  const url = httpUrl(text(form, "extract_url", 2000))
  if (!url) return { ok: false, error: "Masukkan URL produk yang valid (http/https)." }
  const limit = await enforceRateLimit(supabase, `shop-ai:${user.id}`, 40, 3600, { allowLocal: true })
  if (!limit.ok) return { ok: false, error: limit.error }
  try {
    return { ok: true, ...(await extractProduct(url)) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Gagal membaca halaman produk." }
  }
}

/** Unduh gambar eksternal, periksa signature, lalu simpan ke bucket privat. */
async function copyImage(supabase: Staff["supabase"], userId: string, src: string) {
  const file = await safeFetch(src, { accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8", maxBytes: IMAGE_LIMIT, timeoutMs: 15_000 })
  const match = IMAGE_TYPES.find(([type]) => matchesMedia(file.bytes.subarray(0, 32), type))
  if (!match) throw new Error("Format gambar tidak didukung.")
  const path = `${userId}-${crypto.randomUUID()}.${match[1]}`
  const { error } = await supabase.storage.from("content-media").upload(path, file.bytes, { contentType: match[0], cacheControl: "0", upsert: false })
  if (error) throw new Error(error.message)
  return path
}

export async function saveProduct(form: FormData) {
  await requireCsrf(form, PAGE)
  const { supabase, user } = await requirePlatformStaff(PAGE)
  const id = safeUuid(form.get("id"))
  const back = id ? `${PAGE}?edit=${id}` : PAGE

  const title = text(form, "title", 160)
  const sourceUrl = httpUrl(text(form, "source_url", 2000))
  const saleMode = form.get("sale_mode") === "direct" ? "direct" : "external"
  const isReferral = saleMode === "external" && form.get("is_referral") === "on"
  const stockRaw = text(form, "stock", 10)
  const stock = stockRaw === "" ? null : Number(stockRaw)
  const shippingFlat = Number(text(form, "shipping_flat_idr", 12) || 0)
  const referralUrl = httpUrl(text(form, "referral_url", 2000))
  const price = amount(text(form, "price_amount", 30))
  const compare = amount(text(form, "compare_at_amount", 30))
  const currency = text(form, "currency", 3).toUpperCase() || "IDR"
  if (!title) go(back, "Nama produk wajib diisi.")
  if (sourceUrl === undefined || (saleMode === "external" && !sourceUrl)) go(back, "URL produk eksternal wajib diisi dan harus valid.")
  if (saleMode === "direct" && (price === null || currency !== "IDR")) go(back, "Produk jual langsung wajib punya harga dalam IDR.")
  if (stock !== null && (!Number.isInteger(stock) || stock < 0)) go(back, "Stok harus bilangan bulat ≥ 0.")
  if (!Number.isInteger(shippingFlat) || shippingFlat < 0) go(back, "Ongkir harus bilangan bulat ≥ 0.")
  if (referralUrl === undefined || (isReferral && !referralUrl)) go(back, "Produk referral wajib punya tautan referral yang valid.")
  if (price === undefined || compare === undefined) go(back, "Harga harus berupa angka.")
  if (!/^[A-Z]{3}$/.test(currency)) go(back, "Kode mata uang harus 3 huruf, mis. IDR.")

  let existing: { image_paths: string[] } | null = null
  if (id) {
    const { data } = await supabase.from("shop_products").select("image_paths").eq("id", id).maybeSingle()
    if (!data) go(PAGE, "Produk tidak ditemukan.")
    existing = data
  }
  const kept = form.getAll("keep_image").map(String).filter((p) => PATH_RE.test(p) && existing?.image_paths.includes(p))
  const external = [...new Set(form.getAll("image_url").map((v) => httpUrl(String(v).trim())).filter((v): v is string => Boolean(v)))]
  const room = Math.max(0, MAX_PRODUCT_IMAGES - kept.length)
  const uploaded: string[] = []
  let failed = 0
  for (const src of external.slice(0, room)) {
    try { uploaded.push(await copyImage(supabase, user.id, src)) } catch { failed += 1 }
  }

  const row = {
    title,
    summary: text(form, "summary", 300) || null,
    description: text(form, "description", 10000),
    highlights: text(form, "highlights", 2000).split("\n").map((h) => h.replace(/^[-•*\s]+/, "").trim().slice(0, 160)).filter((h) => h.length >= 2).slice(0, 8),
    price_amount: price,
    compare_at_amount: compare,
    currency,
    brand: text(form, "brand", 80) || null,
    category: text(form, "category", 80) || null,
    store_name: text(form, "store_name", 80) || null,
    image_paths: [...kept, ...uploaded],
    source_url: sourceUrl,
    sale_mode: saleMode,
    stock: saleMode === "direct" ? stock : null,
    shipping_flat_idr: saleMode === "direct" ? shippingFlat : 0,
    is_referral: isReferral,
    referral_url: isReferral ? referralUrl : null,
    is_published: form.get("is_published") === "on",
    ai_model: text(form, "ai_model", 200) || null,
    updated_at: new Date().toISOString(),
  }
  const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "produk"}-${crypto.randomUUID().slice(0, 8)}`
  const { error } = id
    ? await supabase.from("shop_products").update(row).eq("id", id)
    : await supabase.from("shop_products").insert({ ...row, slug })
  if (error) {
    if (uploaded.length) await supabase.storage.from("content-media").remove(uploaded)
    go(back, message(error))
  }
  const removed = (existing?.image_paths ?? []).filter((p) => !kept.includes(p))
  if (removed.length) await supabase.storage.from("content-media").remove(removed)
  const note = failed ? ` ${failed} gambar gagal diambil dari situs asal.` : ""
  go(PAGE, undefined, `${id ? "Produk diperbarui." : "Produk disimpan."}${note}`)
}

export async function setProductVisibility(form: FormData) {
  await requireCsrf(form, PAGE)
  const { supabase } = await requirePlatformStaff(PAGE)
  const id = safeUuid(form.get("id"))
  if (!id) go(PAGE, "Produk tidak valid.")
  const { error } = await supabase.from("shop_products").update({ is_published: form.get("publish") === "yes", updated_at: new Date().toISOString() }).eq("id", id)
  if (error) go(PAGE, message(error))
  go(PAGE, undefined, "Status produk diperbarui.")
}

export async function deleteProduct(form: FormData) {
  await requireCsrf(form, PAGE)
  const { supabase } = await requirePlatformStaff(PAGE)
  const id = safeUuid(form.get("id"))
  if (!id) go(PAGE, "Produk tidak valid.")
  const { data, error } = await supabase.from("shop_products").delete().eq("id", id).select("image_paths").maybeSingle()
  if (error) go(PAGE, message(error))
  if (data?.image_paths?.length) await supabase.storage.from("content-media").remove(data.image_paths)
  go(PAGE, undefined, "Produk dihapus.")
}
