/** Tipe dan utilitas toko yang aman dipakai di klien maupun server. */
export const MAX_PRODUCT_IMAGES = 6

export type ProductDraft = {
  title: string
  summary: string
  description: string
  highlights: string[]
  price_amount: number | null
  compare_at_amount: number | null
  currency: string
  brand: string
  category: string
  store_name: string
  source_url: string
  image_urls: string[]
}

export type ExtractResult =
  | { ok: true; draft: ProductDraft; candidates: string[]; model: string; notes: string[] }
  | { ok: false; error: string }

export function formatPrice(amount: number | string | null | undefined, currency = "IDR") {
  if (amount === null || amount === undefined || amount === "") return null
  const value = Number(amount)
  if (!Number.isFinite(value)) return null
  try {
    return new Intl.NumberFormat("id-ID", { style: "currency", currency, maximumFractionDigits: currency === "IDR" ? 0 : 2 }).format(value)
  } catch {
    return `${currency} ${value.toLocaleString("id-ID")}`
  }
}

export function shopImageUrl(path: string) {
  return `/api/content-media/${encodeURIComponent(path)}`
}
