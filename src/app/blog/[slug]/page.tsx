import { notFound } from "next/navigation"
import { BlogBody } from "@/components/blog-body"
import { ContentMedia } from "@/components/content-media"
import { readBlogDocument } from "@/lib/blog-document"
import { createClient } from "@/lib/supabase/server"
export const dynamic = "force-dynamic"
export default async function BlogArticle({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const supabase = await createClient()
  const { data } = await supabase.from("blog_posts").select("title,body,body_format,cover_path,media_path,media_kind,youtube_id,link_url").eq("slug", slug).eq("is_published", true).maybeSingle()
  if (!data) notFound()
  const doc = readBlogDocument(data.body, data.body_format)
  return <article className="mx-auto max-w-3xl space-y-6 px-4 py-10">
    <h1 className="font-display text-4xl">{data.title}</h1>
    {data.body_format === "json" ? <>
      {data.cover_path && <ContentMedia path={data.cover_path} kind="photo" title={data.title} />}
      {doc && <BlogBody doc={doc} title={data.title} />}
    </> : <>
      <ContentMedia path={data.media_path} kind={data.media_kind} title={data.title} youtubeId={data.youtube_id} />
      <div className="whitespace-pre-wrap leading-relaxed">{data.body}</div>
    </>}
    {data.link_url && <a className="text-sea underline" href={data.link_url} target="_blank" rel="noopener noreferrer">Buka tautan terkait</a>}
  </article>
}
