import { timingSafeEqual } from "node:crypto"
import { appBaseUrl, reviewReminderEmailHtml, sendResendEmail } from "@/lib/email"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET ?? ""
  const header = request.headers.get("authorization") ?? ""
  const token = header.startsWith("Bearer ") ? header.slice(7) : ""
  if (secret.length < 16 || token.length !== secret.length) return false
  return timingSafeEqual(Buffer.from(token), Buffer.from(secret))
}

async function run(request: Request) {
  if (!authorized(request)) return new Response(null, { status: 401 })
  const admin = createAdminClient()
  const { data, error } = await admin.rpc("due_review_reminders", { p_limit: 20 })
  if (error) return Response.json({ sent: 0, failed: 0, error: "gagal membaca antrian" }, { status: 500 })
  let sent = 0
  let failed = 0
  for (const row of data ?? []) {
    const path = row.target === "booking" ? `/akun/pesanan/${row.target_id}` : `/akun/order/${row.target_id}`
    const result = await sendResendEmail({
      to: row.email,
      subject: "Bagaimana perjalanan Anda bersama BikinTour?",
      html: reviewReminderEmailHtml(row.person, row.title, `${appBaseUrl()}${path}`),
    })
    if (!result.ok) {
      failed += 1
      continue
    }
    const saved = await admin.from("review_reminders").insert(
      row.target === "booking" ? { booking_id: row.target_id } : { order_id: row.target_id },
    )
    if (saved.error) failed += 1
    else sent += 1
  }
  return Response.json({ sent, failed })
}

export function GET(request: Request) {
  return run(request)
}

export function POST(request: Request) {
  return run(request)
}
