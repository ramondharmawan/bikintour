import { PendingLink as Link } from "@/components/pending-link"
import { createClient } from "@/lib/supabase/server"
import { formatPrice, shopImageUrl } from "@/lib/shop"

export const dynamic = "force-dynamic"

export default async function ShopPage() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("shop_products")
    .select("slug,title,summary,price_amount,compare_at_amount,currency,store_name,image_paths,is_referral")
    .eq("is_published", true)
    .order("created_at", { ascending: false })

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="font-display text-4xl">Shop</h1>
      <p className="mt-2 text-muted-foreground">Perlengkapan dan produk pilihan untuk perjalanan Anda.</p>
      {error ? <p className="mt-6">Produk belum dapat dimuat.</p> : !data?.length ? <p className="mt-6">Belum ada produk.</p> : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {data.map((p) => {
            const price = formatPrice(p.price_amount, p.currency)
            const compare = formatPrice(p.compare_at_amount, p.currency)
            return (
              <Link key={p.slug} href={`/shop/${p.slug}`} className="group flex flex-col gap-3 rounded-2xl border bg-card p-3 transition hover:shadow-md">
                {p.image_paths?.[0] ? <img src={shopImageUrl(p.image_paths[0])} alt={p.title} loading="lazy" className="aspect-square w-full rounded-xl object-cover" /> : <div className="aspect-square w-full rounded-xl bg-secondary" />}
                <div className="flex flex-1 flex-col gap-1">
                  <h2 className="line-clamp-2 font-medium group-hover:underline">{p.title}</h2>
                  {p.summary && <p className="line-clamp-2 text-sm text-muted-foreground">{p.summary}</p>}
                  <div className="mt-auto flex items-baseline gap-2 pt-2">
                    {price && <span className="font-semibold">{price}</span>}
                    {compare && <span className="text-xs text-muted-foreground line-through">{compare}</span>}
                  </div>
                  <p className="text-xs text-muted-foreground">{p.store_name}{p.is_referral ? " · Tautan afiliasi" : ""}</p>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </main>
  )
}
