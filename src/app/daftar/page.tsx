import { PendingLink as Link } from "@/components/pending-link"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getI18n } from "@/i18n/get-locale"
import { signUp } from "@/server/auth-actions"
import { CsrfField } from "@/components/csrf-field"

export default async function SignUpPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { dict } = await getI18n()
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-12">
      <h1 className="font-display text-4xl">{dict.auth.signUpTitle}</h1>
      <Flash error={query.error} ok={query.ok} />
      <p className="text-sm text-muted-foreground">{dict.auth.signUpHint}</p>
      <form action={signUp} className="space-y-3 rounded-2xl border bg-card p-4">
        <CsrfField />
        <Label htmlFor="full_name">{dict.auth.fullName}</Label>
        <Input id="full_name" name="full_name" required />
        <Label htmlFor="phone">{dict.auth.phone}</Label>
        <Input id="phone" name="phone" required />
        <Label htmlFor="email">{dict.schedule.contactEmail}</Label>
        <Input id="email" name="email" type="email" required />
        <Label htmlFor="password">{dict.auth.password}</Label>
        <Input id="password" name="password" type="password" required minLength={8} />
        <Button type="submit" className="w-full">
          {dict.nav.signUp}
        </Button>
      </form>
      <p className="text-sm">
        {dict.auth.hasAccount}{" "}
        <Link className="underline" href="/masuk">
          {dict.nav.signIn}
        </Link>{" "}
        ·{" "}
        <Link className="underline" href="/daftar/mitra">
          {dict.footer.registerOperator}
        </Link>
      </p>
    </div>
  )
}
