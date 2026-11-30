import { Flash } from "@/components/flash"
import { PackageForm } from "@/components/package-form"
import { readCsrfCookie } from "@/lib/csrf"
import { requirePlatform } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function AdminPackages({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const csrf = await readCsrfCookie()
  const [{ data: operators, error: operatorError }, { data: packages, error }, gallery] = await Promise.all([
    supabase.from("operators").select("id, brand_name").order("brand_name"),
    supabase.from("tour_packages").select("id, title, is_published, price_idr, cover_path").order("title"),
    supabase.from("gallery_items").select("id,title,media_path,media_kind,youtube_id,is_published").order("created_at", { ascending: false }),
  ])
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl">Paket dan konten</h1>
        <p className="mt-1 text-sm text-muted-foreground">Tambahkan foto utama serta foto atau video pengalaman agar calon tamu melihat preview tur.</p>
      </div>
      <Flash error={query.error || error?.message || operatorError?.message || gallery.error?.message} ok={query.ok} />
      <PackageForm csrf={csrf} operators={operators ?? []} gallery={gallery.data ?? []} />
      {(packages ?? []).map((item) => <p key={item.id} className="text-sm">{item.title} · {item.is_published ? "tayang" : "draf"}{item.cover_path ? " · ada foto utama" : ""}</p>)}
    </div>
  )
}
