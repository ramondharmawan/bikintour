/** Label dan hitungan tampilan checkout (aman untuk klien). Nominal resmi tetap dihitung di database. */
export const DEPOSIT_PERCENT = 20

export function depositOf(total: number) {
  return Math.ceil((total * DEPOSIT_PERCENT) / 100)
}

export const methodLabel: Record<string, string> = { paypal: "PayPal", bank_transfer: "Transfer bank", cash: "Tunai", platform_manual: "Manual" }
export const purposeLabel: Record<string, string> = { full: "Pembayaran penuh", deposit: `DP ${DEPOSIT_PERCENT}%`, balance: "Pelunasan" }
export const paymentStatusLabel: Record<string, string> = {
  pending: "Menunggu pembayaran",
  awaiting_verification: "Bukti sedang diverifikasi",
  paid: "Diterima",
  rejected: "Ditolak",
  cancelled: "Dibatalkan",
  needs_review: "Ditinjau admin",
}
export const orderStatusLabel: Record<string, string> = {
  pending_payment: "Menunggu pembayaran",
  deposit_paid: "DP diterima, pelunasan setelah tour",
  paid: "Lunas",
  completed: "Selesai",
  cancelled: "Dibatalkan",
}
export const orderKindLabel: Record<string, string> = { tour_package: "Paket tour", ai_tour: "Tour AI", shop: "Produk shop" }

export type OrderDueInput = { status: string; payment_plan: string; total_idr: number; deposit_idr: number; paid_idr: number }
export function orderDue(order: OrderDueInput) {
  if (order.status === "pending_payment") {
    return order.payment_plan === "deposit"
      ? { purpose: "deposit", amount: order.deposit_idr }
      : { purpose: "full", amount: order.total_idr }
  }
  if (order.status === "deposit_paid") return { purpose: "balance", amount: order.total_idr - order.paid_idr }
  return null
}

export function usd(amountIdr: number, idrPerUsd: number) {
  return (Math.ceil((amountIdr / idrPerUsd) * 100) / 100).toFixed(2)
}
