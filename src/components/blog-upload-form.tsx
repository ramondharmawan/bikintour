"use client"

import { useRef, useState } from "react"
import { BlogEditor, type BlogEditorHandle, type GalleryChoice } from "@/components/blog-editor"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { saveBlog } from "@/server/content-actions"

export function BlogUploadForm({ csrf, gallery }: { csrf: string; gallery: GalleryChoice[] }) {
  const editorRef = useRef<BlogEditorHandle>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState("")
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setStatus("")
    try {
      const article = await editorRef.current?.collect()
      if (!article) throw new Error("Editor belum siap.")
      form.set("body", article.body)
      if (article.coverPath) form.set("cover_path", article.coverPath)
      setStatus("Menyimpan artikel…")
      await saveBlog(form)
    } catch (error) {
      if (error && typeof error === "object" && "digest" in error && String(error.digest).startsWith("NEXT_REDIRECT")) throw error
      setStatus(error instanceof Error ? error.message : "Artikel gagal disimpan.")
      setBusy(false)
    }
  }
  return <form onSubmit={submit} className="grid gap-4 rounded-2xl border bg-card p-5">
    <input type="hidden" name="csrf" value={csrf} />
    <label className="grid gap-1 text-sm">Judul<Input name="title" required maxLength={160} /></label>
    <BlogEditor ref={editorRef} csrf={csrf} gallery={gallery} onStatus={setStatus} />
    <label className="grid gap-1 text-sm">Tautan terkait (opsional)<Input name="link_url" type="url" placeholder="https://..." /></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_published" /> Tampilkan di situs</label>
    {status && <p role="status" className="text-sm">{status}</p>}
    <Button className="w-fit" type="submit" disabled={busy}>{busy ? "Memproses…" : "Simpan artikel"}</Button>
  </form>
}
