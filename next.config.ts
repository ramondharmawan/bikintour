import type { NextConfig } from "next"

/** Header non-CSP. Content-Security-Policy di-set di middleware dengan nonce per request. */
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
]

function serverActionOrigins() {
  const origins = new Set(["bikintour.apps.grok.bot", "localhost:4317", "127.0.0.1:4317"])
  const base = process.env.APP_BASE_URL
  if (base) {
    try {
      origins.add(new URL(base).host)
    } catch {
      // APP_BASE_URL tidak valid
    }
  }
  return [...origins]
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Di belakang proxy, Origin publik tidak sama dengan Host internal.
  // Tanpa ini Next menolak semua Server Action (lupa sandi, daftar, pesan tiket).
  experimental: {
    serverActions: {
      allowedOrigins: serverActionOrigins(),
      bodySizeLimit: "8mb",
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ]
  },
}

export default nextConfig
