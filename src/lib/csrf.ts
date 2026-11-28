import { cookies, headers } from "next/headers"
import { csrfCookie, csrfMatches, originAllowed } from "@/lib/csrf-edge"

export { csrfCookie, csrfMatches, newCsrfToken, originAllowed, sameOriginPost } from "@/lib/csrf-edge"

/** Baca token CSRF yang diset middleware (hanya baca di Server Component). */
export async function readCsrfCookie() {
  const jar = await cookies()
  return jar.get(csrfCookie)?.value || ""
}

/** Double-submit CSRF + same-origin untuk Server Action (cadangan login, dll.). */
export async function assertCsrfForm(formData: FormData) {
  const jar = await cookies()
  const formToken = String(formData.get("csrf") || "")
  if (!csrfMatches(jar.get(csrfCookie)?.value, formToken)) return false

  const h = await headers()
  return originAllowed(h.get("origin") || h.get("referer"))
}
