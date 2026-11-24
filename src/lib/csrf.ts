import { cookies } from "next/headers"
import { csrfCookie } from "@/lib/csrf-edge"

export { csrfCookie, csrfMatches, newCsrfToken, sameOriginPost } from "@/lib/csrf-edge"

/** Baca token CSRF yang diset middleware (hanya baca di Server Component). */
export async function readCsrfCookie() {
  const jar = await cookies()
  return jar.get(csrfCookie)?.value || ""
}
