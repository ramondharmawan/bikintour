import { PendingLink as Link } from "@/components/pending-link"
import { ContentMedia } from "@/components/content-media"
import { notFound } from "next/navigation"
import { CheckoutGate } from "@/components/checkout-gate"
import { PublicReviews } from "@/components/public-reviews"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { t } from "@/i18n/dictionaries"
import { getI18n } from "@/i18n/get-locale"
import { rupiah } from "@/lib/format"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

export default async function PackagePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { slug } = await params
  const query = await searchParams
  const { dict } = await getI18n()
  const supabase = await createClient()
  const { data } = await supabase.from("tour_packages").select("*").eq("slug", slug).eq("is_published", true).maybeSingle()
  if (!data) notFound()
  const { data: media } = await supabase.from("tour_package_media").select("id, path, kind, youtube_id, position").eq("package_id", data.id).order("position")
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      {data.cover_path ? <ContentMedia path={data.cover_path} kind="photo" title={data.title} /> : null}
      <p className="text-sm text-muted-foreground">{data.duration_label}</p>
      <h1 className="font-display text-5xl">{data.title}</h1>
      <p className="text-lg">{data.summary}</p>
      <p className="whitespace-pre-wrap text-sm">{data.description}</p>
      {(media ?? []).map((item) => <ContentMedia key={item.id} path={item.path} kind={item.kind} youtubeId={item.youtube_id} title={data.title} />)}
      <p className="font-medium">{t(dict.packages.priceNote, { price: rupiah(data.price_idr) })}</p>
      <Button asChild variant="outline"><Link href="/jadwal">{dict.packages.findBoat}</Link></Button>
      <Flash error={query.error} ok={query.ok} />
      <CheckoutGate kind="tour_package" refId={data.id} back={`/paket/${slug}`} unitPrice={data.price_idr} />
      <PublicReviews operatorId={data.operator_id} packageId={data.id} />
    </article>
  )
}
