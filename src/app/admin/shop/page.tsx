import { PendingLink as Link } from "@/components/pending-link"
import { CsrfField } from "@/components/csrf-field"
import { Flash } from "@/components/flash"
import { ShopProductForm, type EditableProduct } from "@/components/shop-product-form"
import { Button } from "@/components/ui/button"
import { requirePlatform } from "@/lib/session"
import { formatPrice, shopImageUrl } from "@/lib/shop"
import { deleteProduct, setProductVisibility } from "@/server/shop-actions"

export const dynamic = "force-dynamic"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function AdminShop({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const { data, error } = await supabase
    .from("shop_products")
    .select("id,slug,title,price_amount,currency,store_name,image_paths,is_referral,is_published,sale_mode,stock")
    .order("created_at", { ascending: false })

  let editing: EditableProduct | null = null
  if (query.edit && UUID.test(query.edit)) {
    const { data: row } = await supabase.from("shop_products").select("*").eq("id", query.edit).maybeSingle()
    if (row) editing = {
      id: row.id, title: row.title, summary: row.summary ?? "", description: row.description ?? "", highlights: row.highlights ?? [],
      price_amount: row.price_amount === null ? null : Number(row.price_amount), compare_at_amount: row.compare_at_amount === null ? null : Number(row.compare_at_amount),
      currency: row.currency, brand: row.brand ?? "", category: row.category ?? "", store_name: row.store_name ?? "", source_url: row.source_url,
      image_paths: row.image_paths ?? [], is_referral: row.is_referral, referral_url: row.referral_url ?? "", is_published: row.is_published, ai_model: row.ai_model ?? "",
      sale_mode: row.sale_mode === "direct" ? "direct" : "external", stock: row.stock, shipping_flat_idr: row.shipping_flat_idr ?? 0,
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl">Shop</h1>
        <p className="mt-1 text-sm text-muted-foreground">Posting produk yang ditautkan ke website eksternal, baik produk referral maupun non-referral.</p>
      </div>
      <Flash error={query.error || error?.message} ok={query.ok} />
      <h2 className="font-display text-2xl">{editing ? `Edit: ${editing.title}` : "Produk baru"}</h2>
      <ShopProductForm key={editing?.id ?? "new"} csrf={<CsrfField />} product={editing} />
      <h2 className="font-display text-2xl">Daftar produk</h2>
      {!data?.length ? <p className="text-sm text-muted-foreground">Belum ada produk.</p> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((item) => (
            <article key={item.id} className="space-y-3 rounded-2xl border bg-card p-4">
              {item.image_paths?.[0] ? <img src={shopImageUrl(item.image_paths[0])} alt={item.title} className="aspect-square w-full rounded-xl object-cover" /> : <div className="aspect-square w-full rounded-xl bg-secondary" />}
              <h3 className="font-medium">{item.title}</h3>
              <p className="text-sm">{formatPrice(item.price_amount, item.currency) ?? "Harga belum diisi"}</p>
              <p className="text-xs text-muted-foreground">{item.is_published ? "Tayang" : "Draf"} · {item.sale_mode === "direct" ? `Jual langsung · stok ${item.stock ?? "∞"}` : item.is_referral ? "Referral" : "Non-referral"}{item.store_name ? ` · ${item.store_name}` : ""}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" asChild><Link href={`/admin/shop?edit=${item.id}`}>Edit</Link></Button>
                <form action={setProductVisibility}><CsrfField /><input type="hidden" name="id" value={item.id} /><input type="hidden" name="publish" value={item.is_published ? "no" : "yes"} /><Button variant="outline" size="sm" type="submit">{item.is_published ? "Jadikan draf" : "Terbitkan"}</Button></form>
                {item.is_published && <Button variant="ghost" size="sm" asChild><Link href={`/shop/${item.slug}`} target="_blank">Lihat</Link></Button>}
                <form action={deleteProduct}><CsrfField /><input type="hidden" name="id" value={item.id} /><Button variant="ghost" size="sm" type="submit" className="text-destructive">Hapus</Button></form>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
