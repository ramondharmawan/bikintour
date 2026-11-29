import { ContentUploadForm } from "@/components/content-upload-form"
import { CsrfField } from "@/components/csrf-field"
import { ContentList } from "@/components/content-admin"
import { Flash } from "@/components/flash"
import { requirePlatform } from "@/lib/session"
export const dynamic = "force-dynamic"
export default async function AdminGallery({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const { data, error } = await supabase.from("gallery_items").select("id,title,media_path,media_kind,is_published,youtube_id").order("created_at", { ascending: false })
  const items = data ?? []
  return <div className="space-y-6"><div><h1 className="font-display text-3xl">Galeri</h1><p className="mt-1 text-sm text-muted-foreground">Unggah foto atau video, beri judul dan tautan bila diperlukan.</p></div><Flash error={query.error || error?.message} ok={query.ok} /><ContentUploadForm blog={false} csrf={<CsrfField />} /><h2 className="font-display text-2xl">Foto</h2><ContentList items={items.filter(item => item.media_kind === "photo")} blog={false} /><h2 className="font-display text-2xl">Video</h2><ContentList items={items.filter(item => item.media_kind === "video")} blog={false} /></div>
}
