"use server"

import { revalidatePath } from "next/cache"
import { witaInputToIso } from "@/lib/format"
import { googlePlaceId } from "@/lib/reviews"
import {
  go,
  message,
  requireCsrf,
  requireOperatorAccess,
  requireSignedIn,
  safeBack,
  safeUuid,
} from "@/server/helpers"

export async function saveBoat(formData: FormData) {
  const back = safeBack(formData.get("back"), "/operator/boat")
  await requireCsrf(formData, back)
  const operatorId = safeUuid(formData.get("operator_id"))
  if (!operatorId) go(back, "Operator tidak valid.")
  const { supabase } = await requireOperatorAccess(back, operatorId, "boats")
  const payload = {
    operator_id: operatorId,
    name: String(formData.get("name") || "").slice(0, 120),
    description: String(formData.get("description") || "").slice(0, 2000),
    passenger_capacity: Math.min(500, Math.max(0, Number(formData.get("passenger_capacity") || 0))),
    facilities: String(formData.get("facilities") || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 40),
    baggage_policy: String(formData.get("baggage_policy") || "").slice(0, 500),
    safety_info: String(formData.get("safety_info") || "").slice(0, 500),
    is_active: formData.get("is_active") === "on",
  }
  const id = safeUuid(formData.get("id"))
  if (id) {
    const { data: existing } = await supabase.from("boats").select("operator_id").eq("id", id).maybeSingle()
    if (!existing || existing.operator_id !== operatorId) go(back, "Boat tidak ditemukan untuk operator ini.")
  }
  const query = id
    ? supabase.from("boats").update(payload).eq("id", id).eq("operator_id", operatorId)
    : supabase.from("boats").insert(payload)
  const { error } = await query
  if (error) go(back, message(error))
  revalidatePath(back)
  go(back, undefined, "Boat disimpan.")
}

export async function saveRoute(formData: FormData) {
  const back = safeBack(formData.get("back"), "/operator/rute")
  await requireCsrf(formData, back)
  const operatorId = safeUuid(formData.get("operator_id"))
  const origin = safeUuid(formData.get("origin_port_id"))
  const destination = safeUuid(formData.get("destination_port_id"))
  if (!operatorId || !origin || !destination) go(back, "Data rute tidak valid.")
  const { supabase } = await requireOperatorAccess(back, operatorId, "routes")
  const payload = {
    operator_id: operatorId,
    origin_port_id: origin,
    destination_port_id: destination,
    name: String(formData.get("name") || "").slice(0, 120),
    duration_minutes: Math.min(7 * 24 * 60, Math.max(0, Number(formData.get("duration_minutes") || 0))),
    is_active: formData.get("is_active") === "on",
  }
  const { error } = await supabase.from("routes").insert(payload)
  if (error) go(back, message(error))
  go(back, undefined, "Rute disimpan.")
}

export async function saveDeparture(formData: FormData) {
  const back = safeBack(formData.get("back"), "/operator/jadwal")
  await requireCsrf(formData, back)
  const operatorId = safeUuid(formData.get("operator_id"))
  const boatId = safeUuid(formData.get("boat_id"))
  const routeId = safeUuid(formData.get("route_id"))
  if (!operatorId || !boatId || !routeId) go(back, "Data jadwal tidak valid.")
  const { supabase } = await requireOperatorAccess(back, operatorId, "schedules")
  const [{ data: boat }, { data: route }] = await Promise.all([
    supabase.from("boats").select("id").eq("id", boatId).eq("operator_id", operatorId).maybeSingle(),
    supabase.from("routes").select("id").eq("id", routeId).eq("operator_id", operatorId).maybeSingle(),
  ])
  if (!boat || !route) go(back, "Boat atau rute bukan milik operator ini.")
  const depart = new Date(witaInputToIso(String(formData.get("depart_at") || "")))
  const arrive = new Date(witaInputToIso(String(formData.get("arrive_at") || "")))
  if (Number.isNaN(depart.getTime()) || Number.isNaN(arrive.getTime())) {
    go(back, "Waktu keberangkatan tidak valid.")
  }
  const cutoffHours = Math.min(72, Math.max(0, Number(formData.get("cutoff_hours") || 2)))
  const payload = {
    operator_id: operatorId,
    boat_id: boatId,
    route_id: routeId,
    depart_at: depart.toISOString(),
    arrive_at: arrive.toISOString(),
    capacity: Math.min(500, Math.max(0, Number(formData.get("capacity") || 0))),
    sell_quota: Math.min(500, Math.max(0, Number(formData.get("sell_quota") || 0))),
    booking_cutoff_at: new Date(depart.getTime() - cutoffHours * 3600_000).toISOString(),
    status: String(formData.get("status") || "draft").slice(0, 32),
    notes: String(formData.get("notes") || "").slice(0, 500),
  }
  const { error } = await supabase.from("departures").insert(payload)
  if (error) go(back, message(error))
  go(back, undefined, "Jadwal disimpan.")
}

export async function saveFare(formData: FormData) {
  const back = safeBack(formData.get("back"), "/operator/harga")
  await requireCsrf(formData, back)
  const operatorId = safeUuid(formData.get("operator_id"))
  const routeId = safeUuid(formData.get("route_id"))
  if (!operatorId || !routeId) go(back, "Data harga tidak valid.")
  const { supabase } = await requireOperatorAccess(back, operatorId, "fares")
  const { data: route } = await supabase
    .from("routes")
    .select("id")
    .eq("id", routeId)
    .eq("operator_id", operatorId)
    .maybeSingle()
  if (!route) go(back, "Rute bukan milik operator ini.")
  const payload = {
    operator_id: operatorId,
    route_id: routeId,
    valid_from: String(formData.get("valid_from")).slice(0, 32),
    valid_to: String(formData.get("valid_to") || "").slice(0, 32) || null,
    adult_price_idr: Math.min(10_000_000, Math.max(0, Number(formData.get("adult_price_idr") || 0))),
    child_price_idr: Math.min(10_000_000, Math.max(0, Number(formData.get("child_price_idr") || 0))),
    infant_price_idr: Math.min(10_000_000, Math.max(0, Number(formData.get("infant_price_idr") || 0))),
    infant_policy: String(formData.get("infant_policy") || "").slice(0, 400),
    infant_consumes_seat: formData.get("infant_consumes_seat") === "on",
    max_infants_per_adult: Math.min(5, Math.max(0, Number(formData.get("max_infants_per_adult") || 1))),
    cancel_policy: String(formData.get("cancel_policy") || "").slice(0, 500),
    reschedule_policy: String(formData.get("reschedule_policy") || "").slice(0, 500),
    is_active: true,
  }
  const { error } = await supabase.from("fare_rules").insert(payload)
  if (error) go(back, message(error))
  go(back, undefined, "Harga disimpan. Pesanan lama tidak berubah.")
}

export async function saveOperatorProfile(formData: FormData) {
  await requireCsrf(formData, "/operator/profil")
  const id = safeUuid(formData.get("operator_id"))
  if (!id) go("/operator/profil", "Operator tidak valid.")
  const { supabase } = await requireOperatorAccess("/operator/profil", id, "profile")
  const placeId = googlePlaceId(formData.get("google_place_id"))
  if (placeId === undefined) go("/operator/profil", "Place ID Google tidak valid.")
  const { error } = await supabase
    .from("operators")
    .update({
      legal_name: String(formData.get("legal_name") || "").slice(0, 160),
      brand_name: String(formData.get("brand_name") || "").slice(0, 120),
      email: String(formData.get("email") || "").slice(0, 160),
      phone: String(formData.get("phone") || "").slice(0, 40),
      whatsapp: String(formData.get("whatsapp") || "").slice(0, 40),
      address: String(formData.get("address") || "").slice(0, 400),
      description: String(formData.get("description") || "").slice(0, 2000),
      google_place_id: placeId,
    })
    .eq("id", id)
  if (error) go("/operator/profil", message(error))
  go("/operator/profil", undefined, "Profil bisnis disimpan.")
}

export async function requestPort(formData: FormData) {
  await requireCsrf(formData, "/operator/rute")
  const operatorId = safeUuid(formData.get("operator_id"))
  if (!operatorId) go("/operator/rute", "Operator tidak valid.")
  const { supabase } = await requireOperatorAccess("/operator/rute", operatorId, "routes")
  const { error } = await supabase.from("port_requests").insert({
    operator_id: operatorId,
    name: String(formData.get("name") || "").slice(0, 120),
    city: String(formData.get("city") || "").slice(0, 80),
    province: String(formData.get("province") || "").slice(0, 80),
    note: String(formData.get("note") || "").slice(0, 400),
  })
  if (error) go("/operator/rute", message(error))
  go("/operator/rute", undefined, "Usulan pelabuhan dikirim ke admin.")
}

export async function submitChange(formData: FormData) {
  await requireCsrf(formData, "/operator/perubahan")
  const departure = safeUuid(formData.get("departure_id"))
  if (!departure) go("/operator/perubahan", "Keberangkatan tidak valid.")
  const { supabase: authed } = await requireSignedIn("/operator/perubahan")
  const { data: dep } = await authed
    .from("departures")
    .select("operator_id")
    .eq("id", departure)
    .maybeSingle()
  if (!dep?.operator_id) go("/operator/perubahan", "Keberangkatan tidak ditemukan.")
  const { supabase } = await requireOperatorAccess(
    "/operator/perubahan",
    dep.operator_id,
    "changes",
  )
  const depart = String(formData.get("proposed_depart_at") || "")
  const arrive = String(formData.get("proposed_arrive_at") || "")
  const boat = safeUuid(formData.get("proposed_boat_id")) || null
  if (boat) {
    const { data: owned } = await supabase
      .from("boats")
      .select("id")
      .eq("id", boat)
      .eq("operator_id", dep.operator_id)
      .maybeSingle()
    if (!owned) go("/operator/perubahan", "Boat bukan milik operator ini.")
  }
  const { error } = await supabase.rpc("submit_change_request", {
    p_departure: departure,
    p_type: String(formData.get("request_type") || "").slice(0, 40),
    p_depart: depart ? witaInputToIso(depart) : null,
    p_arrive: arrive ? witaInputToIso(arrive) : null,
    p_boat: boat,
    p_reason: String(formData.get("reason") || "").slice(0, 500),
  })
  if (error) go("/operator/perubahan", message(error))
  go("/operator/perubahan", undefined, "Pengajuan tercatat. Perubahan pada pesanan aktif menunggu admin.")
}
