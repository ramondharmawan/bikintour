import { PendingLink as Link } from "@/components/pending-link"
import { CsrfField } from "@/components/csrf-field"
import { OrderCheckoutForm } from "@/components/order-checkout-form"
import { Button } from "@/components/ui/button"
import { getSession } from "@/lib/session"

function tomorrowWita() {
  const now = new Date(Date.now() + 8 * 3600_000 + 24 * 3600_000)
  return now.toISOString().slice(0, 10)
}

type Props = Omit<React.ComponentProps<typeof OrderCheckoutForm>, "csrf" | "minDate" | "contact">

/** Form checkout bila pelanggan sudah masuk; jika belum, ajak masuk dulu. */
export async function CheckoutGate(props: Props) {
  const { supabase, user } = await getSession()
  if (!user || !supabase) {
    return (
      <div className="rounded-2xl border bg-card p-5">
        <p className="mb-3 text-sm">Masuk atau daftar untuk memesan dan membayar.</p>
        <Button asChild><Link href={`/masuk?next=${encodeURIComponent(props.back)}`}>Masuk untuk memesan</Link></Button>
      </div>
    )
  }
  const { data: profile } = await supabase.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle()
  return (
    <OrderCheckoutForm
      {...props}
      csrf={<CsrfField />}
      minDate={tomorrowWita()}
      contact={{ name: profile?.full_name ?? "", email: user.email ?? "", phone: profile?.phone ?? "" }}
    />
  )
}
