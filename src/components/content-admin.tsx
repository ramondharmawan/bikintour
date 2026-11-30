import { CsrfField } from "@/components/csrf-field"
import { ContentMedia } from "@/components/content-media"
import { Button } from "@/components/ui/button"
import { setContentVisibility } from "@/server/content-actions"

type Item = { id: string; title: string; media_path: string | null; media_kind: string | null; is_published: boolean; youtube_id: string | null; cover_path?: string | null }
export function ContentList({ items, blog }: { items: Item[]; blog: boolean }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">Belum ada konten.</p>
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.map(item => <article key={item.id} className="space-y-3 rounded-2xl border bg-card p-4">
    <ContentMedia path={item.cover_path || item.media_path} kind={item.cover_path ? "photo" : item.media_kind} title={item.title} youtubeId={item.cover_path ? null : item.youtube_id} />
    <h3 className="font-medium">{item.title}</h3><p className="text-sm text-muted-foreground">{item.is_published ? "Tayang" : "Draf"}</p>
    <form action={setContentVisibility}><CsrfField /><input type="hidden" name="id" value={item.id} /><input type="hidden" name="type" value={blog ? "blog" : "gallery"} /><input type="hidden" name="publish" value={item.is_published ? "no" : "yes"} /><Button variant="outline" type="submit">{item.is_published ? "Jadikan draf" : "Terbitkan"}</Button></form>
  </article>)}</div>
}
