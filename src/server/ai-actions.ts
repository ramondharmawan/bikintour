"use server"

import { redirect } from "next/navigation"
import { generateAiTourPlan } from "@/lib/openrouter"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import {
  clientIp,
  enforceRateLimit,
  go,
  hashBucket,
  message,
} from "@/server/helpers"

export async function createAiTour(formData: FormData) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) go(`/masuk?next=${encodeURIComponent("/paket/ai")}`)
  if (!user.email_confirmed_at) {
    await supabase.auth.signOut()
    go(`/masuk?next=${encodeURIComponent("/paket/ai")}`, "Verifikasi email dulu sebelum memakai paket AI.")
  }

  const origin = String(formData.get("origin") || "").trim().slice(0, 80)
  const destination = String(formData.get("destination") || "").trim().slice(0, 80)
  const days = Number(formData.get("days") || 0)
  const travelers = Number(formData.get("travelers") || 0)
  const budgetRaw = String(formData.get("budget_idr") || "").replace(/\D/g, "").slice(0, 12)
  const budgetIdr = budgetRaw ? Number(budgetRaw) : null
  const interests = String(formData.get("interests") || "").trim().slice(0, 120)
  const consented = String(formData.get("openrouter_consent") || "") === "on"

  if (!consented) {
    go("/paket/ai", "Centang persetujuan pengiriman data trip ke OpenRouter terlebih dahulu.")
  }
  if (!origin || !destination) go("/paket/ai", "Isi kota asal dan tujuan.")
  if (!Number.isFinite(days) || days < 1 || days > 14) go("/paket/ai", "Durasi harus 1–14 hari.")
  if (!Number.isFinite(travelers) || travelers < 1 || travelers > 20) {
    go("/paket/ai", "Penumpang harus 1–20 orang.")
  }

  const ip = await clientIp()
  const ipLimit = await enforceRateLimit(supabase, `ai:ip:${hashBucket(ip)}`, 5, 3600)
  if (!ipLimit.ok) go("/paket/ai", ipLimit.error)
  try {
    const admin = createAdminClient()
    const { data: globalOk, error: globalError } = await admin.rpc("claim_ai_global_rate_limit", {
      p_limit: 40,
      p_window_seconds: 3600,
    })
    if (globalError || !globalOk) go("/paket/ai", "Kuota AI platform sedang penuh. Coba lagi nanti.")
  } catch {
    go("/paket/ai", "Layanan AI sementara tidak tersedia.")
  }

  const { data: planId, error: reserveError } = await supabase.rpc("reserve_ai_tour_plan", {
    p_origin: origin,
    p_destination: destination,
    p_days: days,
    p_travelers: travelers,
    p_budget: budgetIdr ?? 0,
    p_interests: interests,
  })
  if (reserveError || !planId) go("/paket/ai", message(reserveError))

  const since = new Date().toISOString()
  const [{ data: ports }, { data: packages }, { data: departureRows }] = await Promise.all([
    supabase.from("ports").select("city, name").eq("is_active", true).order("city").limit(20),
    supabase
      .from("tour_packages")
      .select("title, summary, price_idr, duration_label")
      .eq("is_published", true)
      .order("title")
      .limit(4),
    supabase
      .from("public_departures")
      .select("id, origin_city, destination_city, depart_at, brand_name, boat_name, adult_price_idr, seats_left")
      .gte("depart_at", since)
      .order("depart_at")
      .limit(40),
  ])
  const departures = (departureRows ?? [])
    .filter(
      (row) =>
        (row.origin_city === origin && row.destination_city === destination) ||
        (row.origin_city === destination && row.destination_city === origin) ||
        row.origin_city === origin ||
        row.destination_city === destination,
    )
    .slice(0, 10)

  let generated
  try {
    generated = await generateAiTourPlan({
      origin,
      destination,
      days,
      travelers,
      budgetIdr,
      interests,
      ports: ports ?? [],
      packages: packages ?? [],
      departures,
    })
  } catch (error) {
    await supabase.rpc("release_ai_tour_plan", { p_id: planId })
    go("/paket/ai", error instanceof Error ? error.message : "Gagal menyusun paket AI.")
  }

  const { error } = await supabase.rpc("finalize_ai_tour_plan", {
    p_id: planId,
    p_plan: generated.plan,
    p_model: generated.model,
  })
  if (error) {
    await supabase.rpc("release_ai_tour_plan", { p_id: planId })
    go("/paket/ai", message(error))
  }
  redirect(`/paket/ai/${planId}`)
}
