"use client"

import { useState } from "react"
import * as tus from "tus-js-client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { matchesMedia, mediaTypes, PHOTO_LIMIT_MB, VIDEO_LIMIT_MB } from "@/lib/content-validation"
import { prepareContentUpload, saveBlog, saveGallery } from "@/server/content-actions"

export function ContentUploadForm({ blog, csrf }: { blog: boolean; csrf: React.ReactNode }) {
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState("")
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const file = form.get("file")
    const youtube = String(form.get("youtube_url") || "").trim()
    if (file instanceof File && file.size && youtube) { setStatus("Pilih file atau YouTube, bukan keduanya."); return }
    if (!blog && (!(file instanceof File) || !file.size) && !youtube) { setStatus("Pilih file atau masukkan tautan YouTube."); return }
    setBusy(true)
    try {
      if (file instanceof File && file.size) {
        const limit = file.type.startsWith("image/") ? PHOTO_LIMIT_MB : VIDEO_LIMIT_MB
        if (!mediaTypes[file.type] || file.size > limit * 1024 * 1024 || !matchesMedia(new Uint8Array(await file.slice(0, 32).arrayBuffer()), file.type)) throw new Error(`Format file tidak sesuai atau melebihi ${limit} MB.`)
        form.set("upload_type", file.type)
        form.set("upload_size", String(file.size))
        form.delete("file")
        const ticket = await prepareContentUpload(form)
        await new Promise<void>((resolve, reject) => {
          const upload = new tus.Upload(file, {
            endpoint: ticket.endpoint, headers: { "x-signature": ticket.token, apikey: ticket.key },
            metadata: { bucketName: "content-media", objectName: ticket.path, contentType: file.type, cacheControl: "0" },
            chunkSize: 6 * 1024 * 1024, retryDelays: [0, 1000, 3000, 5000],
            onError: reject, onSuccess: () => resolve(),
            onProgress: (sent, total) => setStatus(`Mengunggah ${Math.floor(sent / total * 100)}%`),
          })
          upload.start()
        })
        form.set("media_path", ticket.path)
      } else form.delete("file")
      setStatus("Menyimpan konten…")
      await (blog ? saveBlog(form) : saveGallery(form))
    } catch (error) {
      if (error && typeof error === "object" && "digest" in error && String(error.digest).startsWith("NEXT_REDIRECT")) throw error
      setStatus(error instanceof Error ? error.message : "Unggahan gagal. Coba lagi.")
      setBusy(false)
    }
  }
  return <form onSubmit={submit} className="grid gap-4 rounded-2xl border bg-card p-5">{csrf}
    <label className="grid gap-1 text-sm">Judul<Input name="title" required maxLength={160} /></label>
    {blog && <label className="grid gap-1 text-sm">Isi artikel<Textarea name="body" required rows={10} maxLength={30000} /></label>}
    <label className="grid gap-1 text-sm">Foto atau video<Input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" /><span className="text-muted-foreground">Foto maksimal 25 MB; video maksimal 50 MB.</span></label>
    <label className="grid gap-1 text-sm">Atau tautan video YouTube<Input name="youtube_url" type="url" placeholder="https://www.youtube.com/watch?v=..." /></label>
    <label className="grid gap-1 text-sm">Tautan terkait (opsional)<Input name="link_url" type="url" placeholder="https://..." /></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_published" /> Tampilkan di situs</label>
    {status && <p role="status" className="text-sm">{status}</p>}<Button className="w-fit" type="submit" disabled={busy}>{busy ? "Memproses…" : `Simpan ${blog ? "artikel" : "media"}`}</Button>
  </form>
}
