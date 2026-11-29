import { notFound } from "next/navigation"
import { CheckoutGate } from "@/components/checkout-gate"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/server"
import { formatPrice, shopImageUrl } from "@/lib/shop"

export const dynamic = "force-dynamic"

export default async function ShopProduct({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { slug } = await params
  const query = await searchParams
  const supabase = await createClient()
  const { data: p } = await supabase
    .from("shop_products")
    .select("id,sale_mode,stock,shipping_flat_idr,title,summary,description,highlights,price_amount,compare_at_amount,currency,brand,category,store_name,image_paths,source_url,is_referral,referral_url")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle()
  if (!p) notFound()

  const direct = p.sale_mode === "direct"
  const href = p.is_referral && p.referral_url ? p.referral_url : p.source_url ?? "#"
  const price = formatPrice(p.price_amount, p.currency)
  const compare = formatPrice(p.compare_at_amount, p.currency)
  const images: string[] = p.image_paths ?? []

  return (
    <main className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-2">
      <div className="space-y-3">
        {images[0] ? <img src={shopImageUrl(images[0])} alt={p.title} className="aspect-square w-full rounded-2xl border object-cover" /> : <div className="aspect-square w-full rounded-2xl bg-secondary" />}
        {images.length > 1 && <div className="grid grid-cols-5 gap-2">{images.slice(1).map((path) => <img key={path} src={shopImageUrl(path)} alt="" loading="lazy" className="aspect-square w-full rounded-lg border object-cover" />)}</div>}
      </div>
      <div className="space-y-5">
        <div>
          {(p.brand || p.category) && <p className="text-sm text-muted-foreground">{[p.brand, p.category].filter(Boolean).join(" · ")}</p>}
          <h1 className="font-display text-4xl">{p.title}</h1>
          {p.summary && <p className="mt-2 text-muted-foreground">{p.summary}</p>}
        </div>
        {price && <div className="flex items-baseline gap-3"><span className="text-3xl font-semibold">{price}</span>{compare && <span className="text-muted-foreground line-through">{compare}</span>}</div>}
        <Flash error={query.error} ok={query.ok} />
        {direct ? (
          p.stock !== null && p.stock <= 0 ? (
            <p className="rounded-xl border p-3 text-sm">Stok habis.</p>
          ) : (
            <CheckoutGate
              kind="shop"
              refId={p.id}
              back={`/shop/${slug}`}
              unitPrice={Math.round(Number(p.price_amount))}
              shipping={p.shipping_flat_idr ?? 0}
              maxQuantity={Math.min(20, p.stock ?? 20)}
            />
          )
        ) : (
          <>
          <Button size="lg" asChild>
            <a href={href} target="_blank" rel={p.is_referral ? "sponsored nofollow noopener noreferrer" : "noopener noreferrer"}>
              Beli{p.store_name ? ` di ${p.store_name}` : ""}
            </a>
          </Button>
          <p className="text-xs text-muted-foreground">
            {p.is_referral
              ? "Ini tautan afiliasi. BikinTour dapat menerima komisi bila Anda membeli lewat tautan ini, tanpa biaya tambahan bagi Anda. Transaksi, harga akhir, dan pengiriman diatur oleh penjual."
              : "Anda akan diarahkan ke website penjual. Harga dan ketersediaan dapat berubah; transaksi diatur oleh penjual."}
          </p>
          </>
        )}
        {p.highlights?.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm">{p.highlights.map((h: string) => <li key={h}>{h}</li>)}</ul>}
        {p.description && <div className="whitespace-pre-wrap leading-relaxed">{p.description}</div>}
      </div>
    </main>
  )
}
