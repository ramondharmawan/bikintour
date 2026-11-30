"use client"

import { useEffect, useImperativeHandle, useRef, useState } from "react"
import { Node, mergeAttributes, type JSONContent } from "@tiptap/core"
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type NodeViewProps } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import * as tus from "tus-js-client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { mediaKind, validateBlogDocument } from "@/lib/blog-document"
import { matchesMedia, mediaTypes, youtubeId, PHOTO_LIMIT_MB, VIDEO_LIMIT_MB } from "@/lib/content-validation"
import { discardBlogUploads, prepareContentUpload } from "@/server/content-actions"

export type GalleryChoice = { id: string; title: string; media_path: string | null; media_kind: string | null; youtube_id: string | null; is_published: boolean }
export type BlogEditorHandle = { collect: () => Promise<{ body: string; coverPath: string | null }> }
type Picker = "cover" | "image" | "video" | "youtube"
const localFiles = new Map<string, { file: File; url: string }>()
const imageAccept = "image/jpeg,image/png,image/webp,image/gif"
const videoAccept = "video/mp4,video/webm"

function MediaView({ node, deleteNode }: NodeViewProps) {
  const local = typeof node.attrs.localId === "string" ? localFiles.get(node.attrs.localId) : null
  const path = typeof node.attrs.path === "string" ? node.attrs.path : ""
  const src = local?.url || (path ? `/api/content-media/${encodeURIComponent(path)}` : "")
  const video = node.type.name === "video"
  return <NodeViewWrapper className="my-3 space-y-2">
    {src ? video ? <video src={src} controls className="aspect-video w-full rounded-xl bg-black" /> : <img src={src} alt="" className="max-h-80 w-full rounded-xl object-contain" /> : <p className="text-sm">Media belum siap.</p>}
    <button type="button" className="text-xs underline" onClick={() => { if (local) URL.revokeObjectURL(local.url); if (typeof node.attrs.localId === "string") localFiles.delete(node.attrs.localId); deleteNode() }}>Hapus</button>
  </NodeViewWrapper>
}

function YoutubeView({ node, deleteNode }: NodeViewProps) {
  const id = typeof node.attrs.id === "string" ? node.attrs.id : ""
  return <NodeViewWrapper className="my-3 space-y-2">
    {/^[A-Za-z0-9_-]{11}$/.test(id) ? <iframe className="aspect-video w-full rounded-xl" src={`https://www.youtube-nocookie.com/embed/${id}`} title="YouTube" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> : <p className="text-sm">Tautan YouTube tidak valid.</p>}
    <button type="button" className="text-xs underline" onClick={deleteNode}>Hapus</button>
  </NodeViewWrapper>
}

function mediaNode(name: "image" | "video") {
  return Node.create({
    name, group: "block", atom: true, draggable: true,
    addAttributes: () => ({ path: { default: null }, localId: { default: null } }),
    parseHTML: () => [{ tag: `blog-${name}` }],
    renderHTML: ({ HTMLAttributes }) => [name === "video" ? "video" : "img", mergeAttributes(HTMLAttributes)],
    addNodeView: () => ReactNodeViewRenderer(MediaView),
  })
}

const YoutubeNode = Node.create({
  name: "youtube", group: "block", atom: true, draggable: true,
  addAttributes: () => ({ id: { default: null } }),
  parseHTML: () => [{ tag: "blog-youtube" }],
  renderHTML: ({ HTMLAttributes }) => ["iframe", mergeAttributes(HTMLAttributes)],
  addNodeView: () => ReactNodeViewRenderer(YoutubeView),
})

function exportDoc(json: JSONContent, replacements: Map<string, string>): unknown {
  if (json.type === "text") {
    const bold = json.marks?.some((mark) => mark.type === "bold")
    return bold ? { type: "text", text: json.text ?? "", marks: [{ type: "bold" }] } : { type: "text", text: json.text ?? "" }
  }
  if (json.type === "image" || json.type === "video") {
    const localId = typeof json.attrs?.localId === "string" ? json.attrs.localId : ""
    return { type: json.type, attrs: { path: replacements.get(localId) || json.attrs?.path } }
  }
  if (json.type === "youtube") return { type: "youtube", attrs: { id: json.attrs?.id } }
  if (json.type === "heading") return { type: "heading", attrs: { level: json.attrs?.level }, content: (json.content ?? []).map((item) => exportDoc(item, replacements)) }
  return { type: json.type, content: (json.content ?? []).map((item) => exportDoc(item, replacements)) }
}

async function checkFile(file: File, imagesOnly: boolean) {
  if (imagesOnly && !file.type.startsWith("image/")) throw new Error("Foto sampul harus berupa gambar.")
  const limit = file.type.startsWith("image/") ? PHOTO_LIMIT_MB : VIDEO_LIMIT_MB
  if (!mediaTypes[file.type] || file.size > limit * 1024 * 1024 || !matchesMedia(new Uint8Array(await file.slice(0, 32).arrayBuffer()), file.type)) throw new Error(`Format file tidak sesuai atau melebihi ${limit} MB.`)
}

export function BlogEditor({ csrf, gallery, onStatus, ref }: { csrf: string; gallery: GalleryChoice[]; onStatus: (message: string) => void; ref?: React.Ref<BlogEditorHandle> }) {
  const coverPath = useRef<string | null>(null)
  const coverFile = useRef<File | null>(null)
  const [coverPreview, setCoverPreview] = useState<string | null>(null)
  const [picker, setPicker] = useState<Picker | null>(null)
  const [youtubeUrl, setYoutubeUrl] = useState("")
  const coverPreviewUrl = useRef<string | null>(null)
  const coverInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit.configure({ blockquote: false, bulletList: false, code: false, codeBlock: false, hardBreak: false, heading: { levels: [2] }, horizontalRule: false, italic: false, link: false, listItem: false, listKeymap: false, orderedList: false, strike: false, underline: false }), mediaNode("image"), mediaNode("video"), YoutubeNode],
    content: { type: "doc", content: [{ type: "paragraph" }] },
    editorProps: { attributes: { class: "min-h-40 outline-none" } },
  })
  useEffect(() => { coverPreviewUrl.current = coverPreview }, [coverPreview])
  useEffect(() => () => { for (const item of localFiles.values()) URL.revokeObjectURL(item.url); localFiles.clear(); if (coverPreviewUrl.current?.startsWith("blob:")) URL.revokeObjectURL(coverPreviewUrl.current) }, [])

  function mediaCount() {
    let count = 0
    editor?.state.doc.descendants((node) => { if (node.type.name === "image" || node.type.name === "video" || node.type.name === "youtube") count += 1 })
    return count
  }
  function insertNode(content: JSONContent) {
    if (mediaCount() >= 20) { onStatus("Satu artikel paling banyak 20 foto atau video."); return }
    editor?.chain().focus().insertContent(content).run()
    setPicker(null)
  }
  async function addFile(file: File, kind: "image" | "video") {
    if (mediaCount() >= 20) { onStatus("Satu artikel paling banyak 20 foto atau video."); return }
    await checkFile(file, kind === "image")
    const localId = crypto.randomUUID()
    localFiles.set(localId, { file, url: URL.createObjectURL(file) })
    insertNode({ type: kind, attrs: { localId } })
  }
  function addYoutube(value: string) {
    const id = youtubeId(value)
    if (!id) { onStatus("Tautan YouTube tidak valid."); return }
    insertNode({ type: "youtube", attrs: { id } })
    setYoutubeUrl("")
  }
  async function chooseCover(file: File) {
    await checkFile(file, true)
    if (coverPreview?.startsWith("blob:")) URL.revokeObjectURL(coverPreview)
    coverFile.current = file
    coverPath.current = null
    setCoverPreview(URL.createObjectURL(file))
    setPicker(null)
  }
  function chooseGalleryCover(item: GalleryChoice) {
    if (!item.media_path) return
    if (coverPreview?.startsWith("blob:")) URL.revokeObjectURL(coverPreview)
    coverFile.current = null
    coverPath.current = item.media_path
    setCoverPreview(`/api/content-media/${encodeURIComponent(item.media_path)}`)
    setPicker(null)
  }
  function clearCover() {
    if (coverPreview?.startsWith("blob:")) URL.revokeObjectURL(coverPreview)
    coverFile.current = null
    coverPath.current = null
    setCoverPreview(null)
  }

  useImperativeHandle(ref, () => ({
    async collect() {
      if (!editor) throw new Error("Editor belum siap.")
      const created: string[] = []
      const upload = async (file: File) => {
        const form = new FormData()
        form.set("csrf", csrf)
        form.set("page", "/admin/blog")
        form.set("upload_type", file.type)
        form.set("upload_size", String(file.size))
        const ticket = await prepareContentUpload(form)
        await new Promise<void>((resolve, reject) => {
          const task = new tus.Upload(file, {
            endpoint: ticket.endpoint, headers: { "x-signature": ticket.token, apikey: ticket.key },
            metadata: { bucketName: "content-media", objectName: ticket.path, contentType: file.type, cacheControl: "0" },
            chunkSize: 6 * 1024 * 1024, retryDelays: [0, 1000, 3000, 5000],
            onError: reject, onSuccess: () => resolve(),
            onProgress: (sent, total) => onStatus(`Mengunggah ${Math.floor(sent / total * 100)}%`),
          })
          task.start()
        })
        created.push(ticket.path)
        return ticket.path
      }
      try {
        if (coverFile.current) coverPath.current = await upload(coverFile.current)
        const pending: string[] = []
        editor.state.doc.descendants((node) => { if (typeof node.attrs.localId === "string" && localFiles.has(node.attrs.localId)) pending.push(node.attrs.localId) })
        const replacements = new Map<string, string>()
        for (const localId of pending) {
          const file = localFiles.get(localId)?.file
          if (!file) continue
          replacements.set(localId, await upload(file))
        }
        if (coverPath.current && mediaKind(coverPath.current) !== "photo") throw new Error("Foto sampul harus berupa gambar.")
        const article = validateBlogDocument(exportDoc(editor.getJSON(), replacements))
        if (!article.ok) throw new Error(article.error)
        return { body: JSON.stringify(article.doc), coverPath: coverPath.current }
      } catch (error) {
        if (error && typeof error === "object" && "digest" in error) throw error
        if (created.length) {
          const form = new FormData()
          form.set("csrf", csrf)
          form.set("paths", created.join(","))
          await discardBlogUploads(form)
        }
        throw error
      }
    },
  }), [csrf, editor, onStatus])

  const choices = gallery.filter((item) => picker === "youtube" ? item.youtube_id : item.media_path && item.media_kind === (picker === "video" ? "video" : "photo") && !item.youtube_id)
  return <div className="grid gap-4">
    <div className="grid gap-2 text-sm">
      <span>Foto sampul</span>
      {coverPreview && <img src={coverPreview} alt="Pratinjau foto sampul" className="max-h-56 w-full rounded-xl object-cover" />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => coverInput.current?.click()}>Unggah baru</Button>
        <Button type="button" variant="outline" onClick={() => setPicker(picker === "cover" ? null : "cover")}>Dari galeri</Button>
        {coverPreview && <Button type="button" variant="ghost" onClick={clearCover}>Hapus sampul</Button>}
      </div>
      <input ref={coverInput} className="hidden" type="file" accept={imageAccept} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void chooseCover(file).catch((error: unknown) => onStatus(error instanceof Error ? error.message : "Foto sampul tidak valid.")) }} />
      <span className="text-muted-foreground">Opsional. Foto maksimal {PHOTO_LIMIT_MB} MB.</span>
    </div>
    <div className="grid gap-2 text-sm">
      <span>Isi artikel</span>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={editor?.isActive("bold") ? "default" : "outline"} onClick={() => editor?.chain().focus().toggleBold().run()}>Tebal</Button>
        <Button type="button" variant={editor?.isActive("heading", { level: 2 }) ? "default" : "outline"} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>Judul</Button>
        <Button type="button" variant="outline" onClick={() => setPicker(picker === "image" ? null : "image")}>Sisip foto</Button>
        <Button type="button" variant="outline" onClick={() => setPicker(picker === "video" ? null : "video")}>Sisip video</Button>
        <Button type="button" variant="outline" onClick={() => setPicker(picker === "youtube" ? null : "youtube")}>Sisip YouTube</Button>
      </div>
      {picker && <div className="grid gap-3 rounded-xl border p-3">
        <div className="flex items-center justify-between gap-2"><span>{picker === "cover" ? "Pilih foto sampul" : picker === "image" ? "Sisip foto" : picker === "video" ? "Sisip video" : "Sisip YouTube"}</span><button type="button" className="text-xs underline" onClick={() => setPicker(null)}>Tutup</button></div>
        {picker === "youtube" ? <div className="flex gap-2"><Input value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} type="url" placeholder="https://www.youtube.com/watch?v=..." /><Button type="button" variant="outline" onClick={() => addYoutube(youtubeUrl)}>Sisipkan</Button></div> : picker !== "cover" && <Button type="button" variant="outline" className="w-fit" onClick={() => fileInput.current?.click()}>Unggah baru</Button>}
        {choices.length ? <div className="grid gap-2 sm:grid-cols-3">{choices.map((item) => <button type="button" key={item.id} className="rounded-xl border p-2 text-left" onClick={() => picker === "cover" ? chooseGalleryCover(item) : picker === "youtube" && item.youtube_id ? addYoutube(`https://www.youtube.com/watch?v=${item.youtube_id}`) : item.media_path && insertNode({ type: picker === "video" ? "video" : "image", attrs: { path: item.media_path } })}>
          {item.media_kind === "photo" && item.media_path ? <img src={`/api/content-media/${encodeURIComponent(item.media_path)}`} alt="" className="mb-2 aspect-video w-full rounded-lg object-cover" /> : <span className="mb-2 block text-xs text-muted-foreground">{item.youtube_id ? "YouTube" : "Video"}</span>}
          <span className="line-clamp-2 text-sm">{item.title}</span>
          {!item.is_published && <span className="mt-1 block text-xs text-muted-foreground">Belum tayang di galeri</span>}
        </button>)}</div> : <p className="text-muted-foreground">Belum ada media galeri untuk pilihan ini.</p>}
      </div>}
      <input ref={fileInput} className="hidden" type="file" accept={picker === "video" ? videoAccept : imageAccept} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file && (picker === "image" || picker === "video")) void addFile(file, picker).catch((error: unknown) => onStatus(error instanceof Error ? error.message : "Berkas tidak valid.")) }} />
      <div className="rounded-md border px-3 py-2 [&_.ProseMirror]:min-h-40 [&_.ProseMirror]:outline-none [&_.ProseMirror_h2]:font-display [&_.ProseMirror_h2]:text-2xl [&_.ProseMirror_p]:my-2">
        <EditorContent editor={editor} />
      </div>
      <span className="text-muted-foreground">Foto maksimal {PHOTO_LIMIT_MB} MB. Video maksimal {VIDEO_LIMIT_MB} MB.</span>
    </div>
  </div>
}
