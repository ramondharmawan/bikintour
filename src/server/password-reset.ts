import { appBaseUrl, passwordResetEmailHtml, sendResendEmail } from "@/lib/email"
import { sealRecoveryToken } from "@/lib/recovery-seal"
import { createAdminClient } from "@/lib/supabase/admin"

const genericOk =
  "Jika email terdaftar, tautan atur ulang sudah dikirim. Cek kotak masuk dan folder spam."

export async function deliverPasswordReset(email: string) {
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${appBaseUrl()}/atur-ulang-sandi` },
    })
    const hashedToken = data?.properties?.hashed_token
    if (error || !hashedToken) {
      const msg = (error?.message || "").toLowerCase()
      const missing = !error || msg.includes("not found") || msg.includes("does not exist")
      if (missing) return { ok: genericOk }
      return { error: "Layanan atur ulang sementara tidak tersedia. Coba lagi nanti." }
    }

    const sealed = sealRecoveryToken(hashedToken)
    const resetLink = `${appBaseUrl()}/auth/pulihkan/${sealed}`
    const sent = await sendResendEmail({
      to: email,
      subject: "Atur ulang kata sandi BikinTour",
      html: passwordResetEmailHtml(resetLink),
    })
    if (!sent.ok) return { error: "Pengiriman email gagal. Coba lagi nanti." }
    return { ok: genericOk }
  } catch {
    return { error: "Layanan atur ulang sementara tidak tersedia. Coba lagi nanti." }
  }
}
