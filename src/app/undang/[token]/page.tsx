import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { requireUser } from "@/lib/session"
import { acceptInvite } from "@/server/admin-actions"
import { CsrfField } from "@/components/csrf-field"

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { token } = await params
  const query = await searchParams
  const { user } = await requireUser(`/undang/${token}`)
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-12">
      <h1 className="font-display text-4xl">Hubungkan akun</h1>
      <p className="text-sm text-muted-foreground">Undangan hanya berlaku untuk email {user.email}. Tidak ada kata sandi yang dikirim.</p>
      <Flash error={query.error} />
      <form action={acceptInvite}>
        <CsrfField />
        <input type="hidden" name="token" value={token} />
        <Button type="submit">Gabung ke operator</Button>
      </form>
    </div>
  )
}
