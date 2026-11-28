import { PendingLink as Link } from "@/components/pending-link"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getI18n } from "@/i18n/get-locale"
import { readCsrfCookie } from "@/lib/csrf"

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { dict } = await getI18n()
  const csrf = await readCsrfCookie()
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-12">
      <h1 className="font-display text-4xl">{dict.auth.forgotTitle}</h1>
      <p className="text-sm text-muted-foreground">{dict.auth.forgotHint}</p>
      <Flash error={query.error} ok={query.ok} />
      <form action="/api/auth/reset" method="post" className="space-y-3 rounded-2xl border bg-card p-4">
        <input type="hidden" name="csrf" value={csrf} />
        <Label htmlFor="email">{dict.schedule.contactEmail}</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
        <Button type="submit" className="w-full">
          {dict.auth.sendReset}
        </Button>
      </form>
      <p className="text-sm">
        <Link className="underline" href="/masuk">
          {dict.nav.signIn}
        </Link>
      </p>
    </div>
  )
}
