import { confirmEmail } from "@/server/actions"

export default async function VerifyEmailPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  await confirmEmail(token)
  return null
}
