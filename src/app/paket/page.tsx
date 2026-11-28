import { PendingLink as Link } from "@/components/pending-link"
import { Button } from "@/components/ui/button"
import { getI18n } from "@/i18n/get-locale"
import { rupiah } from "@/lib/format"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

export default async function PackagesPage() {
  const { dict } = await getI18n()
  let data: Array<{
    slug: string
    title: string
    summary: string | null
    price_idr: number
    duration_label: string | null
  }> | null = []
  try {
    const supabase = await createClient()
    const result = await supabase.from("tour_packages").select("slug, title, summary, price_idr, duration_label").eq("is_published", true).order("title")
    data = result.data
  } catch {
    data = []
  }
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl">{dict.packages.title}</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{dict.packages.intro}</p>
        </div>
        <Button asChild className="bg-coral text-white hover:bg-coral/90">
          <Link href="/paket/ai">{dict.packages.makeAi}</Link>
        </Button>
      </div>
      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {(data ?? []).length === 0 ? <p>{dict.packages.empty}</p> : null}
        {(data ?? []).map((item) => (
          <Link key={item.slug} href={`/paket/${item.slug}`} className="rounded-2xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">{item.duration_label}</p>
            <h2 className="font-display text-2xl">{item.title}</h2>
            <p className="mt-2 text-sm">{item.summary}</p>
            <p className="mt-3 font-medium">{rupiah(item.price_idr)}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
