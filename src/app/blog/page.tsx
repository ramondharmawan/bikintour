import { PendingLink as Link } from "@/components/pending-link"
import { ContentMedia } from "@/components/content-media"
import { blogExcerpt } from "@/lib/blog-document"
import { createClient } from "@/lib/supabase/server"
export const dynamic = "force-dynamic"
export default async function BlogPage() {
  const supabase = await createClient()
  const { data, error } = await supabase.from("blog_posts").select("slug,title,body,body_format,cover_path,media_path,media_kind,youtube_id").eq("is_published", true).order("created_at", { ascending: false })
  return <main className="mx-auto max-w-6xl px-4 py-10">
    <h1 className="font-display text-4xl">Blog</h1>
    <p className="mt-2 text-muted-foreground">Cerita dan inspirasi perjalanan.</p>
    {error ? <p className="mt-6">Artikel belum dapat dimuat.</p> : !data?.length ? <p className="mt-6">Belum ada artikel.</p> : <div className="mt-6 grid gap-5 md:grid-cols-3">{data.map(post => <article key={post.slug} className="space-y-3 rounded-2xl border bg-card p-4">
      {post.cover_path ? <ContentMedia path={post.cover_path} kind="photo" title={post.title} /> : <ContentMedia path={post.media_path} kind={post.media_kind} title={post.title} youtubeId={post.youtube_id} />}
      <Link href={`/blog/${post.slug}`} className="font-display text-2xl hover:underline">{post.title}</Link>
      <p className="line-clamp-3 text-sm text-muted-foreground">{blogExcerpt(post.body, post.body_format)}</p>
    </article>)}</div>}
  </main>
}
