import { ContentUploadForm } from "@/components/content-upload-form"
import { CsrfField } from "@/components/csrf-field"
import { ContentList } from "@/components/content-admin"
import { Flash } from "@/components/flash"
import { requirePlatform } from "@/lib/session"
export const dynamic = "force-dynamic"
export default async function AdminBlog({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const { data, error } = await supabase.from("blog_posts").select("id,title,media_path,media_kind,is_published,youtube_id").order("created_at", { ascending: false })
  return <div className="space-y-6"><div><h1 className="font-display text-3xl">Blog</h1><p className="mt-1 text-sm text-muted-foreground">Tulis artikel dan tambahkan foto atau video.</p></div><Flash error={query.error || error?.message} ok={query.ok} /><ContentUploadForm blog csrf={<CsrfField />} /><h2 className="font-display text-2xl">Artikel</h2><ContentList items={data ?? []} blog /></div>
}
