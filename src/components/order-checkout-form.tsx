"use client"

import { useState } from "react"
import { useFormStatus } from "react-dom"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { DEPOSIT_PERCENT, depositOf } from "@/lib/checkout"
import { createOrder } from "@/server/checkout-actions"

const idr = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 })

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return <Button type="submit" size="lg" disabled={pending}>{pending ? "Memproses…" : label}</Button>
}

export function OrderCheckoutForm({
  csrf,
  kind,
  refId,
  back,
  unitPrice,
  fixedParticipants,
  shipping = 0,
  maxQuantity = 20,
  minDate,
  contact,
}: {
  csrf: React.ReactNode
  kind: "tour_package" | "ai_tour" | "shop"
  refId: string
  back: string
  /** Paket: harga per orang. Tour AI: total rencana. Shop: harga per barang. */
  unitPrice: number
  fixedParticipants?: number
  shipping?: number
  maxQuantity?: number
  minDate: string
  contact: { name: string; email: string; phone: string }
}) {
  const tour = kind !== "shop"
  const [count, setCount] = useState(fixedParticipants ?? 1)
  const [plan, setPlan] = useState<"full" | "deposit">("full")
  const total = kind === "ai_tour" ? unitPrice : unitPrice * count + (kind === "shop" ? shipping : 0)
  const deposit = depositOf(total)
  const payNow = plan === "deposit" ? deposit : total

  return (
    <form action={createOrder} className="grid gap-4 rounded-2xl border bg-card p-5">
      {csrf}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="ref" value={refId} />
      <input type="hidden" name="back" value={back} />
      <h2 className="font-display text-2xl">{tour ? "Pesan tour ini" : "Beli produk ini"}</h2>

      <div className="grid gap-3 sm:grid-cols-2">
        {tour && <label className="grid gap-1 text-sm">Tanggal tour<Input name="travel_date" type="date" required min={minDate} /></label>}
        {kind === "tour_package" && <label className="grid gap-1 text-sm">Jumlah peserta<Input name="participants" type="number" min={1} max={50} value={count} onChange={(e) => setCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} /></label>}
        {kind === "ai_tour" && <p className="self-end text-sm text-muted-foreground">{fixedParticipants} peserta sesuai rencana</p>}
        {kind === "shop" && <label className="grid gap-1 text-sm">Jumlah<Input name="quantity" type="number" min={1} max={maxQuantity} value={count} onChange={(e) => setCount(Math.max(1, Math.min(maxQuantity, Number(e.target.value) || 1)))} /></label>}
        <label className="grid gap-1 text-sm">Nama lengkap<Input name="contact_name" required minLength={2} maxLength={120} defaultValue={contact.name} /></label>
        <label className="grid gap-1 text-sm">Email<Input name="contact_email" type="email" required maxLength={160} defaultValue={contact.email} /></label>
        <label className="grid gap-1 text-sm">No. WhatsApp / telepon<Input name="contact_phone" required minLength={6} maxLength={40} defaultValue={contact.phone} /></label>
      </div>
      {kind === "shop" && <label className="grid gap-1 text-sm">Alamat pengiriman lengkap<Textarea name="shipping_address" required minLength={10} maxLength={600} rows={3} /></label>}
      <label className="grid gap-1 text-sm">Catatan (opsional)<Textarea name="notes" maxLength={1000} rows={2} /></label>

      {tour && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Cara bayar</legend>
          <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${plan === "full" ? "border-sea" : ""}`}>
            <input type="radio" name="payment_plan" value="full" checked={plan === "full"} onChange={() => setPlan("full")} className="mt-1" />
            <span><span className="font-medium">Bayar penuh sekarang</span><br /><span className="text-sm text-muted-foreground">{idr.format(total)}</span></span>
          </label>
          <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${plan === "deposit" ? "border-sea" : ""}`}>
            <input type="radio" name="payment_plan" value="deposit" checked={plan === "deposit"} onChange={() => setPlan("deposit")} className="mt-1" />
            <span><span className="font-medium">DP {DEPOSIT_PERCENT}% sekarang</span><br /><span className="text-sm text-muted-foreground">{idr.format(deposit)} sekarang, sisa {idr.format(total - deposit)} dilunasi setelah tour selesai</span></span>
          </label>
        </fieldset>
      )}
      {!tour && <input type="hidden" name="payment_plan" value="full" />}

      <div className="rounded-xl bg-secondary/50 p-3 text-sm">
        {kind === "tour_package" && <p>{idr.format(unitPrice)} × {count} peserta</p>}
        {kind === "shop" && <p>{idr.format(unitPrice)} × {count}{shipping ? ` + ongkir ${idr.format(shipping)}` : ""}</p>}
        <p>Total {idr.format(total)}</p>
        <p className="text-base font-semibold">Dibayar sekarang {idr.format(payNow)}</p>
        <p className="mt-1 text-xs text-muted-foreground">Nominal final dihitung ulang oleh sistem. Pembayaran via PayPal atau transfer bank di langkah berikutnya.</p>
      </div>
      <Submit label="Lanjut ke pembayaran" />
    </form>
  )
}
