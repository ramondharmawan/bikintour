import { NextResponse } from "next/server"
import { appBaseUrl } from "@/lib/app-url"
import { createAdminClient } from "@/lib/supabase/admin"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(request: Request) {
  const paymentId = new URL(request.url).searchParams.get("payment") || ""
  let path = "/akun"
  if (UUID.test(paymentId)) {
    const { data } = await createAdminClient().from("checkout_payments").select("booking_id, order_id").eq("id", paymentId).maybeSingle()
    if (data) path = data.booking_id ? `/akun/pesanan/${data.booking_id}` : `/akun/order/${data.order_id}`
  }
  const url = new URL(path, await appBaseUrl())
  url.searchParams.set("error", "Pembayaran PayPal dibatalkan. Anda bisa mencoba lagi atau memilih transfer bank.")
  return NextResponse.redirect(url, 303)
}
