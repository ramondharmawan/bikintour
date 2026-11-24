import { readCsrfCookie } from "@/lib/csrf"

/** Hidden CSRF untuk form Server Action / POST (double-submit cookie). */
export async function CsrfField() {
  const csrf = await readCsrfCookie()
  return <input type="hidden" name="csrf" value={csrf} />
}
