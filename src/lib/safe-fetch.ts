import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

const USER_AGENT = "Mozilla/5.0 (compatible; BikinTourShopBot/1.0)"

function privateIpv4(ip: string) {
  const [a, b] = ip.split(".").map(Number)
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0)) ||
    (a === 198 && (b === 18 || b === 19))
  )
}

function privateIp(ip: string): boolean {
  if (isIP(ip) === 4) return privateIpv4(ip)
  const v = ip.toLowerCase()
  if (v.startsWith("::ffff:")) {
    const tail = v.slice(7)
    // Bentuk heksadesimal (::ffff:7f00:1) ditolak saja.
    return isIP(tail) === 4 ? privateIpv4(tail) : true
  }
  return v === "::" || v === "::1" || /^(fc|fd|fe[89ab]|ff)/.test(v) || v.startsWith("64:ff9b:") || v.startsWith("2001:db8")
}

/** Hanya URL http(s) publik: tanpa kredensial, port standar, dan semua IP hasil DNS harus publik. */
export async function assertPublicUrl(raw: string) {
  let url: URL
  try { url = new URL(raw) } catch { throw new Error("URL tidak valid.") }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Hanya URL http atau https yang diizinkan.")
  if (url.username || url.password) throw new Error("URL tidak boleh berisi kredensial.")
  if (url.port && !["80", "443"].includes(url.port)) throw new Error("Port URL tidak diizinkan.")
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase()
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("Alamat tujuan tidak diizinkan.")
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true }).catch(() => [])
  if (!addresses.length) throw new Error("Domain tidak dapat ditemukan.")
  if (addresses.some(({ address }) => privateIp(address))) throw new Error("Alamat tujuan tidak diizinkan.")
  return url
}

export type FetchedResource = { url: string; contentType: string; bytes: Uint8Array }

/**
 * Ambil URL eksternal dengan batas waktu, batas ukuran, dan pemeriksaan ulang setiap redirect.
 * Catatan: masih ada celah DNS rebinding antara lookup dan koneksi; fitur ini hanya untuk staf platform.
 */
export async function safeFetch(raw: string, opts: { accept: string; maxBytes: number; timeoutMs?: number }): Promise<FetchedResource> {
  let current = raw
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 15_000)
  for (let hop = 0; hop < 5; hop += 1) {
    const url = await assertPublicUrl(current)
    const response = await fetch(url, {
      redirect: "manual",
      signal,
      cache: "no-store",
      headers: { "User-Agent": USER_AGENT, Accept: opts.accept, "Accept-Language": "id-ID,id;q=0.9,en;q=0.8" },
    })
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location")
      await response.body?.cancel()
      if (!location) throw new Error("Redirect tanpa tujuan.")
      current = new URL(location, url).href
      continue
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      throw new Error(`Situs membalas status ${response.status}.`)
    }
    const declared = Number(response.headers.get("content-length"))
    if (Number.isFinite(declared) && declared > opts.maxBytes) {
      await response.body.cancel()
      throw new Error("Berkas terlalu besar.")
    }
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > opts.maxBytes) {
        // Halaman HTML yang sangat besar cukup dipotong; berkas biner ditolak.
        await reader.cancel()
        if (opts.accept.startsWith("text/html")) break
        throw new Error("Berkas terlalu besar.")
      }
      chunks.push(value)
    }
    const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0))
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
    return { url: url.href, contentType: (response.headers.get("content-type") || "").toLowerCase(), bytes }
  }
  throw new Error("Terlalu banyak redirect.")
}
