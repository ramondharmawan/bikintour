import { PendingLink as Link } from "@/components/pending-link"
import { CsrfField } from "@/components/csrf-field"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { methodLabel, orderDue, orderKindLabel, orderStatusLabel, paymentStatusLabel, purposeLabel } from "@/lib/checkout"
import { dateWita, rupiah, whenWita } from "@/lib/format"
import { paypalConfigured } from "@/lib/paypal"
import { requirePlatform } from "@/lib/session"
import { recordPayment, reviewPayment, savePaymentSettings, setOrderStatus } from "@/server/checkout-actions"

export const dynamic = "force-dynamic"

function RecordForm({ target, id }: { target: "booking" | "order"; id: string }) {
  return (
    <form action={recordPayment} className="flex flex-wrap items-center gap-2">
      <CsrfField />
      <input type="hidden" name="target" value={target} />
      <input type="hidden" name="id" value={id} />
      <select name="method" className="h-9 rounded-md border bg-background px-2 text-sm">
        <option value="bank_transfer">Transfer</option>
        <option value="cash">Tunai</option>
      </select>
      <Input name="reference" required minLength={3} placeholder="Referensi / catatan" className="h-9 w-48" />
      <Button type="submit" size="sm" variant="outline">Catat lunas tagihan ini</Button>
    </form>
  )
}

export default async function AdminPayments({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform(true)
  const [{ data: settings }, { data: review }, { data: orders }, { data: bookings }] = await Promise.all([
    supabase.from("payment_settings").select("*").maybeSingle(),
    supabase
      .from("checkout_payments")
      .select("id,purpose,method,amount_idr,amount_usd,status,sender_name,proof_path,review_note,created_at,booking_id,order_id,bookings(code,contact_name),orders(code,title,contact_name)")
      .in("status", ["awaiting_verification", "needs_review"])
      .order("created_at"),
    supabase
      .from("orders")
      .select("id,code,kind,title,status,payment_plan,total_idr,deposit_idr,paid_idr,travel_date,participants,quantity,contact_name,contact_phone,shipping_address,created_at")
      .in("status", ["pending_payment", "deposit_paid", "paid"])
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("bookings")
      .select("id,code,contact_name,total_idr,payment_status,created_at")
      .eq("status", "pending_payment")
      .order("created_at", { ascending: false })
      .limit(30),
  ])

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl">Pembayaran</h1>
        <p className="mt-1 text-sm text-muted-foreground">Verifikasi transfer, tinjau PayPal bermasalah, catat pelunasan, dan atur metode pembayaran.</p>
      </div>
      <Flash error={query.error} ok={query.ok} />

      <section className="space-y-3">
        <h2 className="font-display text-2xl">Perlu ditinjau ({review?.length ?? 0})</h2>
        {!review?.length && <p className="text-sm text-muted-foreground">Tidak ada pembayaran yang menunggu.</p>}
        {(review ?? []).map((p) => {
          const b = Array.isArray(p.bookings) ? p.bookings[0] : p.bookings
          const o = Array.isArray(p.orders) ? p.orders[0] : p.orders
          return (
            <article key={p.id} className="space-y-2 rounded-2xl border bg-card p-4 text-sm">
              <p className="font-medium">{b ? `Tiket boat ${b.code} · ${b.contact_name}` : `${o?.code} · ${o?.title} · ${o?.contact_name}`}</p>
              <p>{purposeLabel[p.purpose]} · {methodLabel[p.method]} · <span className="font-semibold">{rupiah(p.amount_idr)}</span>{p.amount_usd ? ` (USD ${Number(p.amount_usd).toFixed(2)})` : ""} · {paymentStatusLabel[p.status]} · {whenWita(p.created_at)}</p>
              {p.sender_name && <p>Pengirim: {p.sender_name}</p>}
              {p.review_note && <p className="text-amber-800">{p.review_note}</p>}
              {p.proof_path && <a href={`/api/payment-proof/${p.id}`} target="_blank" rel="noopener" className="text-sea underline">Lihat bukti transfer</a>}
              {p.status === "needs_review" && p.method === "paypal" && <p className="text-xs text-muted-foreground">Uang mungkin sudah tertangkap di PayPal. Setujui bila pesanan masih valid, atau tolak lalu refund manual di dasbor PayPal.</p>}
              <div className="flex flex-wrap gap-2">
                <form action={reviewPayment} className="flex gap-2">
                  <CsrfField /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="decision" value="approve" />
                  <Input name="note" placeholder="Referensi (opsional)" className="h-9 w-48" />
                  <Button type="submit" size="sm">Setujui</Button>
                </form>
                <form action={reviewPayment} className="flex gap-2">
                  <CsrfField /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="decision" value="reject" />
                  <Input name="note" required minLength={3} placeholder="Alasan penolakan" className="h-9 w-48" />
                  <Button type="submit" size="sm" variant="outline">Tolak</Button>
                </form>
              </div>
            </article>
          )
        })}
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl">Pesanan tour &amp; shop</h2>
        {!orders?.length && <p className="text-sm text-muted-foreground">Belum ada pesanan aktif.</p>}
        {(orders ?? []).map((o) => {
          const due = orderDue(o)
          return (
            <article key={o.id} className="space-y-2 rounded-2xl border bg-card p-4 text-sm">
              <p className="font-medium">{o.code} · {orderKindLabel[o.kind]} · {o.title}</p>
              <p>{orderStatusLabel[o.status]} · total {rupiah(o.total_idr)} · dibayar {rupiah(o.paid_idr)}{o.payment_plan === "deposit" ? ` · DP ${rupiah(o.deposit_idr)}` : ""}</p>
              <p className="text-muted-foreground">
                {o.contact_name} · {o.contact_phone}
                {o.travel_date ? ` · tour ${dateWita(o.travel_date)} · ${o.participants} peserta` : ` · qty ${o.quantity}`}
              </p>
              {o.shipping_address && <p className="whitespace-pre-wrap text-muted-foreground">Kirim ke: {o.shipping_address}</p>}
              {due && <div className="space-y-1"><p>Tagihan berikutnya: {purposeLabel[due.purpose]} {rupiah(due.amount)}</p><RecordForm target="order" id={o.id} /></div>}
              <div className="flex gap-2">
                {o.status !== "pending_payment" && (
                  <form action={setOrderStatus}><CsrfField /><input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="completed" /><Button size="sm" variant="outline" type="submit">Tandai selesai</Button></form>
                )}
                <form action={setOrderStatus}><CsrfField /><input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="cancelled" /><Button size="sm" variant="ghost" className="text-destructive" type="submit">Batalkan</Button></form>
              </div>
            </article>
          )
        })}
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl">Tiket boat menunggu bayar</h2>
        {!bookings?.length && <p className="text-sm text-muted-foreground">Tidak ada.</p>}
        {(bookings ?? []).map((b) => (
          <article key={b.id} className="space-y-2 rounded-2xl border bg-card p-4 text-sm">
            <p className="font-medium">{b.code} · {b.contact_name} · {rupiah(b.total_idr)} · {whenWita(b.created_at)}{b.payment_status === "pending" ? " · bukti sedang diperiksa" : ""}</p>
            <RecordForm target="booking" id={b.id} />
          </article>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl">Pengaturan</h2>
        {!paypalConfigured() && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">PAYPAL_CLIENT_ID dan PAYPAL_CLIENT_SECRET belum diatur di server; tombol PayPal disembunyikan dari pelanggan.</p>}
        <form action={savePaymentSettings} className="grid gap-3 rounded-2xl border bg-card p-4 text-sm md:grid-cols-2">
          <CsrfField />
          <label className="grid gap-1">Kurs IDR per 1 USD (untuk PayPal)<Input name="idr_per_usd" required defaultValue={settings?.idr_per_usd ?? 16500} /></label>
          <div className="flex flex-col justify-end gap-2">
            <label className="flex items-center gap-2"><input type="checkbox" name="paypal_enabled" defaultChecked={settings?.paypal_enabled ?? true} /> Aktifkan PayPal</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="transfer_enabled" defaultChecked={settings?.transfer_enabled ?? true} /> Aktifkan transfer bank</label>
          </div>
          <label className="grid gap-1">Nama bank<Input name="bank_name" maxLength={80} defaultValue={settings?.bank_name ?? ""} placeholder="mis. BCA" /></label>
          <label className="grid gap-1">Nomor rekening<Input name="bank_account_number" maxLength={40} defaultValue={settings?.bank_account_number ?? ""} /></label>
          <label className="grid gap-1 md:col-span-2">Atas nama<Input name="bank_account_name" maxLength={120} defaultValue={settings?.bank_account_name ?? ""} /></label>
          <label className="grid gap-1 md:col-span-2">Catatan transfer untuk pelanggan<Textarea name="transfer_note" maxLength={500} rows={2} defaultValue={settings?.transfer_note ?? ""} /></label>
          <Button type="submit" className="w-fit">Simpan pengaturan</Button>
        </form>
        <p className="text-xs text-muted-foreground">Kurs disimpan sebagai snapshot di setiap pembayaran PayPal; perubahan kurs tidak mengubah tagihan yang sudah dibuat. <Link href="/admin/audit" className="underline">Lihat audit</Link>.</p>
      </section>
    </div>
  )
}
