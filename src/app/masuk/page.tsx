import { PendingLink as Link } from "@/components/pending-link"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getI18n } from "@/i18n/get-locale"
import { readCsrfCookie } from "@/lib/csrf"
import { safePath } from "@/lib/session"

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { dict } = await getI18n()
  const csrf = await readCsrfCookie()
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-12">
      <h1 className="font-display text-4xl">{dict.auth.signInTitle}</h1>
      <Flash error={query.error} ok={query.ok} />
      <form action="/api/auth/login" method="post" className="space-y-3 rounded-2xl border bg-card p-4">
        <input type="hidden" name="csrf" value={csrf} />
        <input type="hidden" name="next" value={safePath(query.next || "/akun")} />
        <Label htmlFor="email">{dict.schedule.contactEmail}</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
        <Label htmlFor="password">{dict.auth.password}</Label>
        <Input id="password" name="password" type="password" required minLength={6} autoComplete="current-password" />
        <Button type="submit" className="w-full">
          {dict.nav.signIn}
        </Button>
      </form>
      <p className="text-sm">
        <Link className="underline" href="/lupa-sandi">
          {dict.auth.forgotPassword}
        </Link>
      </p>
      <p className="text-sm">
        {dict.auth.noAccount}{" "}
        <Link className="underline" href="/daftar">
          {dict.nav.signUp}
        </Link>
      </p>
    </div>
  )
}
