import { PendingLink as Link } from "@/components/pending-link"
import { redirect } from "next/navigation"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getI18n } from "@/i18n/get-locale"
import { createClient } from "@/lib/supabase/server"
import { updatePassword } from "@/server/auth-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { dict } = await getI18n()
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    redirect(`/lupa-sandi?error=${encodeURIComponent("Sesi atur ulang tidak valid. Minta tautan baru.")}`)
  }

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-12">
      <h1 className="font-display text-4xl">{dict.auth.resetTitle}</h1>
      <p className="text-sm text-muted-foreground">{dict.auth.resetHint}</p>
      <Flash error={query.error} ok={query.ok} />
      <form action={updatePassword} className="space-y-3 rounded-2xl border bg-card p-4">
        <CsrfField />
        <Label htmlFor="password">{dict.auth.newPassword}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
        />
        <Label htmlFor="confirm">{dict.auth.confirmPassword}</Label>
        <Input
          id="confirm"
          name="confirm"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
        />
        <Button type="submit" className="w-full">
          {dict.auth.savePassword}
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
