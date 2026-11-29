import { notFound } from "next/navigation"
import { CsrfField } from "@/components/csrf-field"
import { Flash } from "@/components/flash"
import { PaymentPanel } from "@/components/payment-panel"
import { ReviewBox } from "@/components/review-box"
import { Button } from "@/components/ui/button"
import { orderDue, orderKindLabel, orderStatusLabel, purposeLabel } from "@/lib/checkout"
import { dateWita, rupiah } from "@/lib/format"
import { orderReviewOpen } from "@/lib/reviews"
import { requireUser } from "@/lib/session"
import { cancelOrder } from "@/server/checkout-actions"

export const dynamic = "force-dynamic"

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const query = await searchParams
  const { supabase, user } = await requireUser(`/akun/order/${id}`)
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const { data: order } = await supabase.from("orders").select("*").eq("id", id).maybeSingle()
  if (!order || order.customer_id !== user.id) notFound()
  const due = orderDue(order)
  const tour = order.kind !== "shop"
  const remaining = order.total_idr - order.paid_idr
  const reviewRes = await supabase
    .from("trip_reviews")
    .select("id, rating, body, status, reply_body, reply_at, created_at")
    .eq("order_id", id)
    .maybeSingle()
  const ownReview = reviewRes.error ? null : reviewRes.data
  const photoRes = ownReview
    ? await supabase.from("trip_review_photos").select("id").eq("review_id", ownReview.id)
    : { data: [] as Array<{ id: string }> }
  let placeId: string | null = null
  if (order.tour_package_id) {
    const { data: pack } = await supabase.from("tour_packages").select("operator_id").eq("id", order.tour_package_id).maybeSingle()
    if (pack?.operator_id) {
      const link = await supabase.from("public_operator_links").select("google_place_id").eq("id", pack.operator_id).maybeSingle()
      if (!link.error) placeId = link.data?.google_place_id ?? null
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <p className="text-sm text-muted-foreground">{orderKindLabel[order.kind]} · {order.code}</p>
      <h1 className="font-display text-4xl">{order.title}</h1>
      <Flash error={query.error} ok={query.ok} />
      <div className="space-y-1 rounded-2xl border bg-card p-4 text-sm">
        <p className="font-medium">Status: {orderStatusLabel[order.status] ?? order.status}</p>
        {tour && <p>Tanggal tour {dateWita(order.travel_date)} · {order.participants} peserta</p>}
        {!tour && <p>Jumlah {order.quantity} · ongkir {rupiah(order.shipping_idr)}</p>}
        {order.shipping_address && <p className="whitespace-pre-wrap">Kirim ke: {order.shipping_address}</p>}
        <p>Total {rupiah(order.total_idr)} · sudah dibayar {rupiah(order.paid_idr)}{remaining > 0 && order.paid_idr > 0 ? ` · sisa ${rupiah(remaining)}` : ""}</p>
        {order.payment_plan === "deposit" && <p className="text-muted-foreground">{purposeLabel.deposit} {rupiah(order.deposit_idr)}; sisa {rupiah(order.total_idr - order.deposit_idr)} dilunasi setelah tour selesai.</p>}
        <p className="text-muted-foreground">Kontak: {order.contact_name} · {order.contact_phone} · {order.contact_email}</p>
      </div>
      {(due || order.paid_idr > 0) && (
        <PaymentPanel
          supabase={supabase}
          target="order"
          id={order.id}
          due={due}
          note={due?.purpose === "balance" ? "Pelunasan dilakukan setelah tour selesai. Anda juga bisa melunasi lebih awal, atau membayar langsung ke tim kami di lokasi." : undefined}
        />
      )}
      {order.status === "pending_payment" && (
        <form action={cancelOrder}>
          <CsrfField />
          <input type="hidden" name="id" value={order.id} />
          <Button type="submit" variant="ghost" className="text-destructive">Batalkan pesanan</Button>
        </form>
      )}
      <ReviewBox
        orderId={order.id}
        open={orderReviewOpen(order.kind, order.status, order.travel_date) && !reviewRes.error}
        review={ownReview}
        photoIds={(photoRes.data ?? []).map((photo) => photo.id)}
        placeId={placeId}
      />
    </div>
  )
}
