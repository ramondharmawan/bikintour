import { CsrfField } from "@/components/csrf-field"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { methodLabel, paymentStatusLabel, purposeLabel, usd } from "@/lib/checkout"
import { rupiah, whenWita } from "@/lib/format"
import { paypalConfigured } from "@/lib/paypal"
import { startPayment, uploadTransferProof } from "@/server/checkout-actions"

type Supabase = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>

export type PanelPayment = {
  id: string
  purpose: string
  method: string
  amount_idr: number
  amount_usd: number | null
  status: string
  review_note: string | null
  created_at: string
}

/** Panel bayar untuk satu pesanan boat atau pesanan lain. */
export async function PaymentPanel({
  supabase,
  target,
  id,
  due,
  note,
}: {
  supabase: Supabase
  target: "booking" | "order"
  id: string
  due: { purpose: string; amount: number } | null
  note?: string
}) {
  const [{ data: settings }, { data: rows }] = await Promise.all([
    supabase.from("payment_settings").select("*").maybeSingle(),
    supabase
      .from("checkout_payments")
      .select("id,purpose,method,amount_idr,amount_usd,status,review_note,created_at")
      .eq(target === "booking" ? "booking_id" : "order_id", id)
      .order("created_at", { ascending: false }),
  ])
  const payments = (rows ?? []) as PanelPayment[]
  const open = payments.find((p) => ["pending", "awaiting_verification", "needs_review"].includes(p.status))
  const rate = Number(settings?.idr_per_usd ?? 0)
  const paypalOn = Boolean(settings?.paypal_enabled && paypalConfigured() && rate > 0)
  const transferOn = Boolean(settings?.transfer_enabled && settings?.bank_account_number)

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-4">
      <h2 className="font-display text-2xl">Pembayaran</h2>
      {due && (
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{purposeLabel[due.purpose] ?? due.purpose}</p>
          <p className="text-2xl font-semibold">{rupiah(due.amount)}</p>
          {note && <p className="text-sm text-muted-foreground">{note}</p>}
        </div>
      )}

      {due && open?.status === "pending" && open.method === "bank_transfer" && (
        <div className="space-y-3 rounded-xl border bg-background p-4 text-sm">
          <p className="font-medium">Transfer tepat {rupiah(open.amount_idr)} ke:</p>
          <p>{settings?.bank_name}<br /><span className="font-mono text-base">{settings?.bank_account_number}</span><br />a.n. {settings?.bank_account_name}</p>
          {settings?.transfer_note && <p className="text-muted-foreground">{settings.transfer_note}</p>}
          {target === "booking" && <p className="text-amber-800">Unggah bukti dalam 30 menit sejak pesanan dibuat agar kursi tidak dilepas.</p>}
          <form action={uploadTransferProof} className="grid gap-2">
            <CsrfField />
            <input type="hidden" name="target" value={target} />
            <input type="hidden" name="target_id" value={id} />
            <input type="hidden" name="payment_id" value={open.id} />
            <label className="grid gap-1">Nama pemilik rekening pengirim<Input name="sender_name" required minLength={2} maxLength={120} /></label>
            <label className="grid gap-1">Bukti transfer (JPG/PNG/WEBP/PDF, maks 4 MB)<Input name="proof" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" /></label>
            <Button type="submit" className="w-fit">Kirim bukti transfer</Button>
          </form>
        </div>
      )}

      {open && open.status !== "pending" && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {paymentStatusLabel[open.status]}: {methodLabel[open.method]} {rupiah(open.amount_idr)}. Kami akan memberi kabar setelah diperiksa.
        </p>
      )}

      {due && (!open || open.status === "pending") && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{open ? "Atau ganti metode pembayaran:" : "Pilih metode pembayaran:"}</p>
          <div className="flex flex-wrap gap-2">
            {paypalOn && (
              <form action={startPayment}>
                <CsrfField />
                <input type="hidden" name="target" value={target} />
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="method" value="paypal" />
                <Button type="submit">Bayar dengan PayPal (≈ USD {usd(due.amount, rate)})</Button>
              </form>
            )}
            {transferOn && !(open?.method === "bank_transfer") && (
              <form action={startPayment}>
                <CsrfField />
                <input type="hidden" name="target" value={target} />
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="method" value="bank_transfer" />
                <Button type="submit" variant="outline">Transfer bank manual</Button>
              </form>
            )}
          </div>
          {paypalOn && <p className="text-xs text-muted-foreground">PayPal menagih dalam USD dengan kurs {rupiah(rate)} per USD. Nominal USD final ditampilkan di PayPal.</p>}
          {!paypalOn && !transferOn && <p className="text-sm text-destructive">Metode pembayaran belum tersedia. Hubungi admin.</p>}
        </div>
      )}

      {payments.length > 0 && (
        <div className="space-y-1 border-t pt-3 text-sm">
          <p className="font-medium">Riwayat</p>
          {payments.map((p) => (
            <p key={p.id} className="text-muted-foreground">
              {whenWita(p.created_at)} · {purposeLabel[p.purpose]} · {methodLabel[p.method]} · {rupiah(p.amount_idr)}
              {p.amount_usd ? ` (USD ${Number(p.amount_usd).toFixed(2)})` : ""} · {paymentStatusLabel[p.status]}
              {p.status === "rejected" && p.review_note ? ` — ${p.review_note}` : ""}
            </p>
          ))}
        </div>
      )}
    </section>
  )
}
