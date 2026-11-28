import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"

function sealKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret || secret.length < 32) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY wajib untuk menyegel tautan atur ulang sandi.")
  }
  return createHash("sha256").update(`bt-recovery-v1:${secret}`).digest()
}

/** Segel hashed_token Supabase agar email hanya memuat blob path, bukan query token_hash. */
export function sealRecoveryToken(hashedToken: string, ttlMs = 60 * 60 * 1000) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", sealKey(), iv)
  const plaintext = Buffer.from(JSON.stringify({ t: hashedToken, e: Date.now() + ttlMs }), "utf8")
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, enc]).toString("base64url")
}

export function unsealRecoveryToken(blob: string): string | null {
  if (!blob || blob.length < 40 || blob.length > 800) return null
  if (!/^[A-Za-z0-9_-]+$/.test(blob)) return null
  try {
    const buf = Buffer.from(blob, "base64url")
    if (buf.length < 12 + 16 + 1) return null
    const iv = buf.subarray(0, 12)
    const tag = buf.subarray(12, 28)
    const data = buf.subarray(28)
    const decipher = createDecipheriv("aes-256-gcm", sealKey(), iv)
    decipher.setAuthTag(tag)
    const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8")
    const parsed = JSON.parse(plain) as { t?: unknown; e?: unknown }
    if (typeof parsed.t !== "string" || typeof parsed.e !== "number") return null
    if (Date.now() > parsed.e) return null
    if (parsed.t.length < 16 || parsed.t.length > 256) return null
    return parsed.t
  } catch {
    return null
  }
}
