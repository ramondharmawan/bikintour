import { ContentMedia } from "@/components/content-media"
import type { BlogDoc, BlogText } from "@/lib/blog-document"

function TextRun({ content }: { content?: BlogText[] }) {
  return (content ?? []).map((item, index) => item.marks ? <strong key={index}>{item.text}</strong> : <span key={index}>{item.text}</span>)
}

export function BlogBody({ doc, title }: { doc: BlogDoc; title: string }) {
  return <div className="space-y-4 leading-relaxed">{doc.content.map((block, index) => {
    if (block.type === "heading") return <h2 key={index} className="font-display text-2xl"><TextRun content={block.content} /></h2>
    if (block.type === "image") return <img key={index} src={`/api/content-media/${encodeURIComponent(block.attrs.path)}`} alt={title} className="w-full rounded-xl object-contain" />
    if (block.type === "video" || block.type === "youtube") return <ContentMedia key={index} path={block.type === "video" ? block.attrs.path : null} kind="video" title={title} youtubeId={block.type === "youtube" ? block.attrs.id : null} />
    return <p key={index}><TextRun content={block.content} /></p>
  })}</div>
}
