"use server"

import { redirect } from "next/navigation"
import {
  clientIp,
  enforceRateLimit,
  go,
  hashBucket,
  message,
  readPassengers,
  requireCsrf,
  requireOperatorAccess,
  requirePlatformAdmin,
  requireSignedIn,
  safeBack,
  safeUuid,
} from "@/server/helpers"

export async function placeBooking(formData: FormData) {
  const departureId = safeUuid(formData.get("departure_id"))
  if (!departureId) go("/jadwal", "Keberangkatan tidak valid.")
  await requireCsrf(formData, `/jadwal/${departureId}`)
  const { supabase, user } = await requireSignedIn(`/jadwal/${departureId}`)
  const ip = await clientIp()
  const userLimit = await enforceRateLimit(supabase, `booking:user:${user.id}`, 10, 3600)
  if (!userLimit.ok) go(`/jadwal/${departureId}`, userLimit.error)
  const ipLimit = await enforceRateLimit(supabase, `booking:ip:${hashBucket(ip)}`, 20, 3600)
  if (!ipLimit.ok) go(`/jadwal/${departureId}`, ipLimit.error)
  let passengers
  try {
    passengers = readPassengers(formData)
  } catch (error) {
    go(`/jadwal/${departureId}`, error instanceof Error ? error.message : "Data penumpang tidak valid.")
  }
  const legs = [{ departure_id: departureId, passengers }]
  const returnId = safeUuid(formData.get("return_departure"))
  if (returnId) legs.push({ departure_id: returnId, passengers })
  const expected = Number(formData.get("expected_total") || 0)
  if (!Number.isFinite(expected) || expected < 0 || expected > 50_000_000) {
    go(`/jadwal/${departureId}`, "Total tidak valid.")
  }
  const { data: bookingId, error } = await supabase.rpc("create_booking", {
    p_legs: legs,
    p_contact_name: String(formData.get("contact_name") || "").slice(0, 120),
    p_contact_email: String(formData.get("contact_email") || "").slice(0, 160),
    p_contact_phone: String(formData.get("contact_phone") || "").slice(0, 40),
    p_expected_total: Math.floor(expected),
  })
  if (error || !bookingId) go(`/jadwal/${departureId}`, message(error))
  redirect(`/akun/pesanan/${bookingId}`)
}

export async function checkIn(formData: FormData) {
  await requireCsrf(formData, "/operator/checkin")
  const departure = safeUuid(formData.get("departure_id"))
  if (!departure) go("/operator/checkin", "Keberangkatan tidak valid.")
  const { supabase: probe } = await requireSignedIn("/operator/checkin")
  const { data: dep } = await probe
    .from("departures")
    .select("operator_id")
    .eq("id", departure)
    .maybeSingle()
  if (!dep?.operator_id) go("/operator/checkin", "Keberangkatan tidak ditemukan.")
  const { supabase } = await requireOperatorAccess("/operator/checkin", dep.operator_id, "checkin")
  const { error } = await supabase.rpc("check_in_ticket", {
    p_code: String(formData.get("ticket_code") || "").slice(0, 64),
    p_departure: departure,
    p_method: String(formData.get("method") || "code").slice(0, 32),
  })
  if (error) go("/operator/checkin", message(error))
  go("/operator/checkin", undefined, "Check-in tercatat. Tiket yang sama tidak bisa dipakai lagi.")
}

export async function refundItem(formData: FormData) {
  const back = safeBack(formData.get("back"), "/admin/booking")
  await requireCsrf(formData, back)
  const { supabase } = await requirePlatformAdmin("/admin/booking")
  const item = safeUuid(formData.get("item_id"))
  if (!item) go("/admin/booking", "Item tidak valid.")
  const { error } = await supabase.rpc("refund_booking_item", {
    p_item: item,
    p_reason: String(formData.get("reason") || "").slice(0, 400),
  })
  if (error) go(back, message(error))
  go(back, undefined, "Refund dicatat. Jika item sudah masuk settlement, penyesuaian dibuat.")
}

export async function adminBooking(formData: FormData) {
  await requireCsrf(formData, "/admin/booking")
  const { supabase } = await requirePlatformAdmin("/admin/booking")
  let passengers
  try {
    passengers = readPassengers(formData)
  } catch (error) {
    go("/admin/booking", error instanceof Error ? error.message : "Data penumpang tidak valid.")
  }
  const departureId = safeUuid(formData.get("departure_id"))
  if (!departureId) go("/admin/booking", "Keberangkatan tidak valid.")
  const customer = safeUuid(formData.get("customer_id")) || null
  const { data, error } = await supabase.rpc("admin_create_booking", {
    p_legs: [{ departure_id: departureId, passengers }],
    p_contact_name: String(formData.get("contact_name") || "").slice(0, 120),
    p_contact_email: String(formData.get("contact_email") || "").slice(0, 160),
    p_contact_phone: String(formData.get("contact_phone") || "").slice(0, 40),
    p_customer: customer,
    p_mark_paid: formData.get("mark_paid") === "on",
    p_reference: String(formData.get("reference") || "manual-admin").slice(0, 120),
  })
  if (error) go("/admin/booking", message(error))
  go("/admin/booking", undefined, `Pesanan manual ${data} dibuat atas nama operator pemilik jadwal.`)
}
