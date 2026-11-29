"use client"

import { useRef, useState } from "react"
import { useFormStatus } from "react-dom"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { MAX_PRODUCT_IMAGES, shopImageUrl, type ProductDraft } from "@/lib/shop"
import { extractProductFromUrl, saveProduct } from "@/server/shop-actions"

export type EditableProduct = Omit<ProductDraft, "image_urls"> & {
  id: string
  image_paths: string[]
  is_referral: boolean
  referral_url: string
  is_published: boolean
  ai_model: string
  sale_mode: "external" | "direct"
  stock: number | null
  shipping_flat_idr: number
}

const empty: Omit<ProductDraft, "image_urls"> = {
  title: "", summary: "", description: "", highlights: [], price_amount: null, compare_at_amount: null,
  currency: "IDR", brand: "", category: "", store_name: "", source_url: "",
}

function SubmitButton({ editing }: { editing: boolean }) {
  const { pending } = useFormStatus()
  return <Button type="submit" disabled={pending}>{pending ? "Menyimpan & mengambil gambar…" : editing ? "Simpan perubahan" : "Simpan produk"}</Button>
}

export function ShopProductForm({ csrf, product }: { csrf: React.ReactNode; product?: EditableProduct | null }) {
  const formRef = useRef<HTMLFormElement>(null)
  const [fields, setFields] = useState({ ...empty, ...product, highlights: (product?.highlights ?? []).join("\n") })
  const [saleMode, setSaleMode] = useState<"external" | "direct">(product?.sale_mode ?? "external")
  const [isReferral, setIsReferral] = useState(product?.is_referral ?? false)
  const [referralUrl, setReferralUrl] = useState(product?.referral_url ?? "")
  const [kept, setKept] = useState<string[]>(product?.image_paths ?? [])
  const [candidates, setCandidates] = useState<string[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [manualImage, setManualImage] = useState("")
  const [extractUrl, setExtractUrl] = useState("")
  const [model, setModel] = useState(product?.ai_model ?? "")
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState<string[]>([])
  const [error, setError] = useState("")

  const set = (key: keyof typeof fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFields((f) => ({ ...f, [key]: e.target.value }))
  const room = MAX_PRODUCT_IMAGES - kept.length

  async function runExtract() {
    if (!formRef.current || !extractUrl.trim()) { setError("Tempel URL produk terlebih dahulu."); return }
    setBusy(true); setError(""); setNotes([])
    try {
      const form = new FormData()
      const csrfValue = new FormData(formRef.current).get("csrf")
      if (csrfValue) form.set("csrf", csrfValue)
      form.set("extract_url", extractUrl.trim())
      const result = await extractProductFromUrl(form)
      if (!result.ok) { setError(result.error); return }
      const d = result.draft
      setFields((f) => ({
        ...f,
        title: d.title, summary: d.summary, description: d.description, highlights: d.highlights.join("\n"),
        price_amount: d.price_amount, compare_at_amount: d.compare_at_amount, currency: d.currency,
        brand: d.brand, category: d.category, store_name: d.store_name, source_url: d.source_url,
      }))
      // Tautan yang ditempel berbeda dari halaman akhir biasanya adalah tautan referral/afiliasi.
      if (isReferral && !referralUrl) setReferralUrl(extractUrl.trim())
      setCandidates([...new Set([...d.image_urls, ...result.candidates])])
      setSelected(d.image_urls.slice(0, room))
      setModel(result.model)
      setNotes(result.notes)
    } catch (err) {
      if (err && typeof err === "object" && "digest" in err && String(err.digest).startsWith("NEXT_REDIRECT")) throw err
      setError(err instanceof Error ? err.message : "Gagal menghubungi server.")
    } finally { setBusy(false) }
  }

  function toggle(url: string) {
    setSelected((s) => s.includes(url) ? s.filter((u) => u !== url) : s.length >= room ? s : [...s, url])
  }
  function addManual() {
    const url = manualImage.trim()
    if (!/^https?:\/\//i.test(url)) return
    setCandidates((c) => c.includes(url) ? c : [url, ...c])
    setSelected((s) => s.includes(url) || s.length >= room ? s : [...s, url])
    setManualImage("")
  }

  return (
    <form ref={formRef} action={saveProduct} className="grid gap-5 rounded-2xl border bg-card p-5">
      {csrf}
      {product && <input type="hidden" name="id" value={product.id} />}
      <input type="hidden" name="ai_model" value={model} />
      {kept.map((p) => <input key={p} type="hidden" name="keep_image" value={p} />)}
      {selected.map((u) => <input key={u} type="hidden" name="image_url" value={u} />)}

      <section className="grid gap-2 rounded-xl border border-dashed bg-secondary/40 p-4">
        <p className="text-sm font-medium">Isi otomatis dengan AI</p>
        <p className="text-sm text-muted-foreground">Tempel link produk dari website lain. AI akan membaca halaman lalu mengisi nama, deskripsi, harga, dan gambar. Periksa hasilnya sebelum menyimpan.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input type="url" value={extractUrl} onChange={(e) => setExtractUrl(e.target.value)} placeholder="https://toko-lain.com/produk/..." onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void runExtract() } }} />
          <Button type="button" variant="secondary" onClick={runExtract} disabled={busy}>{busy ? "AI sedang membaca…" : "Ambil dengan AI"}</Button>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notes.length > 0 && <ul className="list-disc pl-5 text-sm text-amber-800">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {model && !busy && !error && <p className="text-xs text-muted-foreground">Sumber isian: {model}</p>}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="grid gap-1 text-sm md:col-span-2">Nama produk<Input name="title" required maxLength={160} value={fields.title} onChange={set("title")} /></label>
        <label className="grid gap-1 text-sm md:col-span-2">Ringkasan singkat<Input name="summary" maxLength={300} value={fields.summary} onChange={set("summary")} /></label>
        <label className="grid gap-1 text-sm md:col-span-2">Deskripsi<Textarea name="description" rows={8} maxLength={10000} value={fields.description} onChange={set("description")} /></label>
        <label className="grid gap-1 text-sm md:col-span-2">Fitur utama (satu per baris)<Textarea name="highlights" rows={4} value={fields.highlights} onChange={set("highlights")} /></label>
        <label className="grid gap-1 text-sm">Harga<Input name="price_amount" inputMode="decimal" value={fields.price_amount ?? ""} onChange={set("price_amount")} placeholder="mis. 250000" /></label>
        <label className="grid gap-1 text-sm">Harga coret (opsional)<Input name="compare_at_amount" inputMode="decimal" value={fields.compare_at_amount ?? ""} onChange={set("compare_at_amount")} /></label>
        <label className="grid gap-1 text-sm">Mata uang<Input name="currency" maxLength={3} value={fields.currency} onChange={set("currency")} /></label>
        <label className="grid gap-1 text-sm">Nama toko / marketplace<Input name="store_name" maxLength={80} value={fields.store_name} onChange={set("store_name")} placeholder="mis. Tokopedia" /></label>
        <label className="grid gap-1 text-sm">Merek<Input name="brand" maxLength={80} value={fields.brand} onChange={set("brand")} /></label>
        <label className="grid gap-1 text-sm">Kategori<Input name="category" maxLength={80} value={fields.category} onChange={set("category")} /></label>
        <label className="grid gap-1 text-sm md:col-span-2">URL produk eksternal{saleMode === "direct" ? " (opsional, sebagai referensi)" : ""}<Input name="source_url" type="url" required={saleMode === "external"} value={fields.source_url} onChange={set("source_url")} placeholder="https://..." />{saleMode === "external" && <span className="text-muted-foreground">Tombol beli mengarah ke sini untuk produk non-referral.</span>}</label>
      </div>

      <section className="grid gap-3 rounded-xl border p-4">
        <p className="text-sm font-medium">Cara menjual</p>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="sale_mode" value="external" checked={saleMode === "external"} onChange={() => setSaleMode("external")} /> Link ke website eksternal</label>
          <label className="flex items-center gap-2"><input type="radio" name="sale_mode" value="direct" checked={saleMode === "direct"} onChange={() => { setSaleMode("direct"); setIsReferral(false) }} /> Jual langsung di BikinTour (checkout PayPal/transfer)</label>
        </div>
        {saleMode === "external" ? <>
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="is_referral" checked={isReferral} onChange={(e) => setIsReferral(e.target.checked)} /> Produk referral / afiliasi</label>
          {isReferral && <label className="grid gap-1 text-sm">Link referral<Input name="referral_url" type="url" required value={referralUrl} onChange={(e) => setReferralUrl(e.target.value)} placeholder="https://link-afiliasi-anda..." /><span className="text-muted-foreground">Tombol beli memakai link ini dan halaman produk menampilkan label afiliasi.</span></label>}
        </> : <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Stok (kosongkan = tidak dibatasi)<Input name="stock" type="number" min={0} defaultValue={product?.stock ?? ""} /></label>
          <label className="grid gap-1 text-sm">Ongkir flat per pesanan (IDR)<Input name="shipping_flat_idr" type="number" min={0} defaultValue={product?.shipping_flat_idr ?? 0} /></label>
          <p className="text-xs text-muted-foreground sm:col-span-2">Produk jual langsung wajib memakai harga dalam IDR.</p>
        </div>}
      </section>

      <section className="grid gap-3">
        <p className="text-sm font-medium">Gambar produk <span className="font-normal text-muted-foreground">({kept.length + selected.length}/{MAX_PRODUCT_IMAGES}, disalin ke penyimpanan BikinTour saat disimpan)</span></p>
        {kept.length > 0 && <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">{kept.map((p) => (
          <button key={p} type="button" onClick={() => setKept((k) => k.filter((x) => x !== p))} className="group relative overflow-hidden rounded-lg border" title="Klik untuk hapus">
            <img src={shopImageUrl(p)} alt="" className="aspect-square w-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-center text-xs text-white opacity-0 group-hover:opacity-100">Hapus</span>
          </button>))}</div>}
        {candidates.length > 0 && <>
          <p className="text-xs text-muted-foreground">Klik gambar untuk memilih atau membatalkan pilihan.</p>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">{candidates.map((u) => {
            const on = selected.includes(u)
            return <button key={u} type="button" onClick={() => toggle(u)} className={`relative overflow-hidden rounded-lg border-2 ${on ? "border-sea" : "border-transparent opacity-60"}`}>
              <img src={u} alt="" referrerPolicy="no-referrer" loading="lazy" className="aspect-square w-full bg-secondary object-cover" />
              {on && <span className="absolute right-1 top-1 rounded-full bg-sea px-1.5 text-xs text-white">{selected.indexOf(u) + 1}</span>}
            </button>
          })}</div>
        </>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input type="url" value={manualImage} onChange={(e) => setManualImage(e.target.value)} placeholder="Tambah URL gambar manual (https://...)" />
          <Button type="button" variant="outline" onClick={addManual} disabled={room <= selected.length}>Tambah gambar</Button>
        </div>
      </section>

      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_published" defaultChecked={product?.is_published ?? false} /> Tampilkan di halaman Shop</label>
      <div className="flex gap-2"><SubmitButton editing={Boolean(product)} />{product && <Button variant="ghost" asChild><a href="/admin/shop">Batal</a></Button>}</div>
    </form>
  )
}
