"use client"

import { useRef, useState } from "react"
import * as tus from "tus-js-client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { matchesMedia, mediaTypes, youtubeId, PHOTO_LIMIT_MB, VIDEO_LIMIT_MB } from "@/lib/content-validation"
import { PACKAGE_MEDIA_LIMIT } from "@/lib/package-media"
import { savePackage } from "@/server/admin-actions"
import { discardBlogUploads, prepareContentUpload } from "@/server/content-actions"

type Operator = { id: string; brand_name: string }
type GalleryItem = { id: string; title: string; media_path: string | null; media_kind: string | null; youtube_id: string | null; is_published: boolean }
type Draft = { key: string; kind: "photo" | "video" | "youtube"; path?: string; file?: File; preview?: string; label: string }
const imageAccept = "image/jpeg,image/png,image/webp,image/gif"
const videoAccept = "video/mp4,video/webm"

async function checkFile(file: File, imagesOnly: boolean) {
  if (imagesOnly && !file.type.startsWith("image/")) throw new Error("Foto utama harus berupa gambar.")
  const limit = file.type.startsWith("image/") ? PHOTO_LIMIT_MB : VIDEO_LIMIT_MB
  if (!mediaTypes[file.type] || file.size > limit * 1024 * 1024 || !matchesMedia(new Uint8Array(await file.slice(0, 32).arrayBuffer()), file.type)) throw new Error(`Format file tidak sesuai atau melebihi ${limit} MB.`)
}

export function PackageForm({ csrf, operators, gallery }: { csrf: string; operators: Operator[]; gallery: GalleryItem[] }) {
  const [status, setStatus] = useState("")
  const [busy, setBusy] = useState(false)
  const [coverPreview, setCoverPreview] = useState<string | null>(null)
  const [coverLabel, setCoverLabel] = useState("")
  const coverFile = useRef<File | null>(null)
  const coverPath = useRef<string | null>(null)
  const [items, setItems] = useState<Draft[]>([])
  const [picker, setPicker] = useState<"cover" | "photo" | "video" | "youtube" | null>(null)
  const [youtubeUrl, setYoutubeUrl] = useState("")
  const coverInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  function addItem(item: Draft) {
    if (items.length >= PACKAGE_MEDIA_LIMIT) { setStatus("Satu paket paling banyak 12 foto atau video."); return }
    setItems((current) => [...current, item])
    setPicker(null)
    setStatus("")
  }
  const choices = gallery.filter((item) => picker === "youtube" ? item.youtube_id : item.media_path && item.media_kind === (picker === "video" ? "video" : "photo") && !item.youtube_id)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setStatus("")
    const created: string[] = []
    const upload = async (file: File) => {
      const ticketForm = new FormData()
      ticketForm.set("csrf", csrf)
      ticketForm.set("page", "/admin/paket")
      ticketForm.set("upload_type", file.type)
      ticketForm.set("upload_size", String(file.size))
      const ticket = await prepareContentUpload(ticketForm)
      await new Promise<void>((resolve, reject) => {
        const task = new tus.Upload(file, {
          endpoint: ticket.endpoint, headers: { "x-signature": ticket.token, apikey: ticket.key },
          metadata: { bucketName: "content-media", objectName: ticket.path, contentType: file.type, cacheControl: "0" },
          chunkSize: 6 * 1024 * 1024, retryDelays: [0, 1000, 3000, 5000],
          onError: reject, onSuccess: () => resolve(),
          onProgress: (sent, total) => setStatus(`Mengunggah ${Math.floor(sent / total * 100)}%`),
        })
        task.start()
      })
      created.push(ticket.path)
      return ticket.path
    }
    try {
      let cover = coverPath.current
      if (coverFile.current) cover = await upload(coverFile.current)
      const media = []
      for (const item of items) {
        if (item.kind === "youtube") {
          const id = youtubeId(item.label)
          if (!id) throw new Error("Tautan YouTube tidak valid.")
          media.push({ type: "youtube", id })
        } else if (item.file) media.push({ type: item.kind, path: await upload(item.file) })
        else if (item.path) media.push({ type: item.kind, path: item.path })
      }
      if (cover) form.set("cover_path", cover)
      form.set("media", JSON.stringify(media))
      setStatus("Menyimpan paket…")
      await savePackage(form)
    } catch (error) {
      if (error && typeof error === "object" && "digest" in error && String(error.digest).startsWith("NEXT_REDIRECT")) throw error
      if (created.length) {
        const cleanup = new FormData()
        cleanup.set("csrf", csrf)
        cleanup.set("page", "/admin/paket")
        cleanup.set("paths", created.join(","))
        await discardBlogUploads(cleanup)
      }
      setStatus(error instanceof Error ? error.message : "Paket gagal disimpan.")
      setBusy(false)
    }
  }

  return <form onSubmit={submit} className="grid gap-3 rounded-2xl border bg-card p-4">
    <input type="hidden" name="csrf" value={csrf} />
    <select name="operator_id" className="h-10 rounded-md border bg-background px-2">
      <option value="">Paket platform, tanpa operator</option>
      {operators.map((operator) => <option key={operator.id} value={operator.id}>{operator.brand_name}</option>)}
    </select>
    <Input name="title" placeholder="Judul" required maxLength={160} />
    <Input name="summary" placeholder="Ringkas" required maxLength={400} />
    <Textarea name="description" placeholder="Isi" required maxLength={4000} />
    <Input name="price_idr" type="number" min={0} required placeholder="Harga" />
    <Input name="duration_label" placeholder="Durasi" maxLength={60} />
    <div className="grid gap-2 text-sm">
      <span>Foto utama</span>
      {coverPreview && <img src={coverPreview} alt="Pratinjau foto utama" className="max-h-48 w-full rounded-xl object-cover" />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => coverInput.current?.click()}>Unggah baru</Button>
        <Button type="button" variant="outline" onClick={() => setPicker(picker === "cover" ? null : "cover")}>Dari galeri</Button>
        {coverPreview && <Button type="button" variant="ghost" onClick={() => { coverFile.current = null; coverPath.current = null; setCoverPreview(null); setCoverLabel("") }}>Hapus</Button>}
      </div>
      {coverLabel && <span className="text-muted-foreground">{coverLabel}</span>}
      <input ref={coverInput} className="hidden" type="file" accept={imageAccept} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (!file) return; void checkFile(file, true).then(() => { coverFile.current = file; coverPath.current = null; setCoverPreview(URL.createObjectURL(file)); setCoverLabel(file.name); setPicker(null) }).catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Foto tidak valid.")) }} />
    </div>
    <div className="grid gap-2 text-sm">
      <span>Foto dan video pengalaman</span>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setPicker(picker === "photo" ? null : "photo")}>Tambah foto</Button>
        <Button type="button" variant="outline" onClick={() => setPicker(picker === "video" ? null : "video")}>Tambah video</Button>
        <Button type="button" variant="outline" onClick={() => setPicker(picker === "youtube" ? null : "youtube")}>Tambah YouTube</Button>
      </div>
      {picker && <div className="grid gap-3 rounded-xl border p-3">
        <div className="flex items-center justify-between"><span>{picker === "youtube" ? "YouTube" : picker === "video" ? "Video" : "Foto"}</span><button type="button" className="text-xs underline" onClick={() => setPicker(null)}>Tutup</button></div>
        {picker === "youtube" ? <div className="flex gap-2"><Input value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} type="url" placeholder="https://www.youtube.com/watch?v=..." /><Button type="button" variant="outline" onClick={() => { const id = youtubeId(youtubeUrl); if (!id) { setStatus("Tautan YouTube tidak valid."); return } addItem({ key: crypto.randomUUID(), kind: "youtube", label: youtubeUrl }); setYoutubeUrl("") }}>Tambahkan</Button></div> : <Button type="button" variant="outline" className="w-fit" onClick={() => fileInput.current?.click()}>Unggah baru</Button>}
        {choices.length ? <div className="grid gap-2 sm:grid-cols-3">{choices.map((item) => <button type="button" key={item.id} className="rounded-xl border p-2 text-left" onClick={() => {
          if (picker === "cover" && item.media_path) { coverFile.current = null; coverPath.current = item.media_path; setCoverPreview(`/api/content-media/${encodeURIComponent(item.media_path)}`); setCoverLabel(item.title); setPicker(null); return }
          if (picker === "youtube" && item.youtube_id) { addItem({ key: crypto.randomUUID(), kind: "youtube", label: `https://www.youtube.com/watch?v=${item.youtube_id}` }); return }
          if (item.media_path && (picker === "photo" || picker === "video")) addItem({ key: crypto.randomUUID(), kind: picker, path: item.media_path, preview: picker === "photo" ? `/api/content-media/${encodeURIComponent(item.media_path)}` : undefined, label: item.title })
        }}>
          {item.media_kind === "photo" && item.media_path ? <img src={`/api/content-media/${encodeURIComponent(item.media_path)}`} alt="" className="mb-2 aspect-video w-full rounded-lg object-cover" /> : <span className="mb-2 block text-xs text-muted-foreground">{item.youtube_id ? "YouTube" : "Video"}</span>}
          <span className="line-clamp-2">{item.title}</span>
          {!item.is_published && <span className="mt-1 block text-xs text-muted-foreground">Belum tayang di galeri</span>}
        </button>)}</div> : <p className="text-muted-foreground">Belum ada media galeri untuk pilihan ini.</p>}
      </div>}
      <input ref={fileInput} className="hidden" type="file" accept={picker === "video" ? videoAccept : imageAccept} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (!file || (picker !== "photo" && picker !== "video")) return; const kind = picker; void checkFile(file, kind === "photo").then(() => addItem({ key: crypto.randomUUID(), kind, file, preview: kind === "photo" ? URL.createObjectURL(file) : undefined, label: file.name })).catch((error: unknown) => setStatus(error instanceof Error ? error.message : "Berkas tidak valid.")) }} />
      {items.map((item) => <div key={item.key} className="flex items-center gap-3 rounded-xl border p-2">
        {item.preview ? <img src={item.preview} alt="" className="h-14 w-20 rounded-lg object-cover" /> : <span className="text-xs text-muted-foreground">{item.kind === "youtube" ? "YouTube" : "Video"}</span>}
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        <button type="button" className="text-xs underline" onClick={() => setItems((current) => current.filter((entry) => entry.key !== item.key))}>Hapus</button>
      </div>)}
      <span className="text-muted-foreground">Foto maksimal {PHOTO_LIMIT_MB} MB. Video maksimal {VIDEO_LIMIT_MB} MB. Bisa diambil dari galeri.</span>
    </div>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_published" defaultChecked /> Tayang di situs</label>
    {status && <p role="status" className="text-sm">{status}</p>}
    <Button type="submit" className="w-max" disabled={busy}>{busy ? "Memproses…" : "Simpan paket"}</Button>
  </form>
}
