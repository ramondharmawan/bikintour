/** Integrasi PayPal Orders v2 (server saja). Tagihan selalu dalam USD karena PayPal tidak mendukung IDR. */

function base() {
  return process.env.PAYPAL_ENV === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com"
}

export function paypalConfigured() {
  return Boolean(process.env.PAYPAL_CLIENT_ID?.trim() && process.env.PAYPAL_CLIENT_SECRET?.trim())
}

async function accessToken() {
  const id = process.env.PAYPAL_CLIENT_ID?.trim()
  const secret = process.env.PAYPAL_CLIENT_SECRET?.trim()
  if (!id || !secret) throw new Error("PayPal belum dikonfigurasi.")
  const response = await fetch(`${base()}/v1/oauth2/token`, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  })
  if (!response.ok) throw new Error("Gagal terhubung ke PayPal.")
  const body = (await response.json()) as { access_token?: string }
  if (!body.access_token) throw new Error("Gagal terhubung ke PayPal.")
  return body.access_token
}

export async function createPaypalOrder(input: { paymentId: string; amountUsd: string; description: string; returnUrl: string; cancelUrl: string }) {
  const token = await accessToken()
  const response = await fetch(`${base()}/v2/checkout/orders`, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "PayPal-Request-Id": `order-${input.paymentId}` },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [{
        reference_id: input.paymentId,
        custom_id: input.paymentId,
        description: input.description.slice(0, 127),
        amount: { currency_code: "USD", value: input.amountUsd },
      }],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: "BikinTour",
            user_action: "PAY_NOW",
            shipping_preference: "NO_SHIPPING",
            return_url: input.returnUrl,
            cancel_url: input.cancelUrl,
          },
        },
      },
    }),
  })
  const body = (await response.json().catch(() => ({}))) as { id?: string; links?: Array<{ rel: string; href: string }> }
  const approve = body.links?.find((link) => link.rel === "payer-action" || link.rel === "approve")?.href
  if (!response.ok || !body.id || !approve) throw new Error("PayPal menolak membuat pembayaran.")
  return { id: body.id, approveUrl: approve }
}

type Capture = { id: string; status: string; amount?: { currency_code: string; value: string }; custom_id?: string }
type OrderBody = { id?: string; status?: string; purchase_units?: Array<{ custom_id?: string; payments?: { captures?: Capture[] } }> }

function readCapture(body: OrderBody) {
  const unit = body.purchase_units?.[0]
  const capture = unit?.payments?.captures?.[0]
  if (!capture) return null
  return { orderStatus: body.status ?? "", captureId: capture.id, captureStatus: capture.status, currency: capture.amount?.currency_code ?? "", value: capture.amount?.value ?? "", customId: capture.custom_id ?? unit?.custom_id ?? "" }
}

/** Capture order yang sudah disetujui pembeli. Aman diulang (idempoten). */
export async function capturePaypalOrder(orderId: string) {
  if (!/^[A-Z0-9]{5,40}$/.test(orderId)) throw new Error("Token PayPal tidak valid.")
  const token = await accessToken()
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "PayPal-Request-Id": `capture-${orderId}` }
  const response = await fetch(`${base()}/v2/checkout/orders/${orderId}/capture`, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(20_000), headers })
  let body = (await response.json().catch(() => ({}))) as OrderBody & { details?: Array<{ issue?: string }> }
  if (!response.ok && body.details?.some((d) => d.issue === "ORDER_ALREADY_CAPTURED")) {
    const again = await fetch(`${base()}/v2/checkout/orders/${orderId}`, { cache: "no-store", headers })
    body = (await again.json().catch(() => ({}))) as OrderBody
  } else if (!response.ok) {
    throw new Error("Pembayaran PayPal belum disetujui atau ditolak.")
  }
  const capture = readCapture(body)
  if (!capture) throw new Error("PayPal tidak mengembalikan data capture.")
  return capture
}
