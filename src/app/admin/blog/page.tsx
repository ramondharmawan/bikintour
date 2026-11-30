import { BlogUploadForm } from "@/components/blog-upload-form"
import { ContentList } from "@/components/content-admin"
import { Flash } from "@/components/flash"
import { readCsrfCookie } from "@/lib/csrf"
import { requirePlatform } from "@/lib/session"
export const dynamic = "force-dynamic"
export default async function AdminBlog({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const csrf = await readCsrfCookie()
  const [{ data, error }, gallery] = await Promise.all([
    supabase.from("blog_posts").select("id,title,media_path,media_kind,is_published,youtube_id,cover_path").order("created_at", { ascending: false }),
    supabase.from("gallery_items").select("id,title,media_path,media_kind,youtube_id,is_published").order("created_at", { ascending: false }),
  ])
  return <div className="space-y-6">
    <div><h1 className="font-display text-3xl">Blog</h1><p className="mt-1 text-sm text-muted-foreground">Tulis artikel, pilih foto sampul, lalu sisipkan foto atau video di dalam teks.</p></div>
    <Flash error={query.error || error?.message || gallery.error?.message} ok={query.ok} />
    <BlogUploadForm csrf={csrf} gallery={gallery.data ?? []} />
    <h2 className="font-display text-2xl">Artikel</h2>
    <ContentList items={data ?? []} blog />
  </div>
}
