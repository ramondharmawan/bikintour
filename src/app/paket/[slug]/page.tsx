import Link from "next/link"
import { notFound } from "next/navigation"
import { Button } from "@/components/ui/button"
import { rupiah } from "@/lib/format"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

export default async function PackagePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const supabase = await createClient()
  const { data } = await supabase.from("tour_packages").select("*").eq("slug", slug).eq("is_published", true).maybeSingle()
  if (!data) notFound()
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <p className="text-sm text-muted-foreground">{data.duration_label}</p>
      <h1 className="font-display text-5xl">{data.title}</h1>
      <p className="text-lg">{data.summary}</p>
      <p className="whitespace-pre-wrap text-sm">{data.description}</p>
      <p className="font-medium">Indikasi paket {rupiah(data.price_idr)}. Tiket boat dihitung terpisah saat memilih keberangkatan.</p>
      <Button asChild><Link href="/jadwal">Cari tiket boat</Link></Button>
    </article>
  )
}
