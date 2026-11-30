"use server"

import { claimContentFiles } from "@/server/content-actions"
import { mediaKind } from "@/lib/blog-document"
import { parsePackageMedia } from "@/lib/package-media"
import { brand } from "@/lib/brand"
import {
  appBaseUrl,
  inviteEmailHtml,
  sanitizeEmailSubject,
  sendResendEmail,
} from "@/lib/email"
import { createClient } from "@/lib/supabase/server"
import {
  EMAIL_RE,
  enforceRateLimit,
  go,
  message,
  requireCsrf,
  requireOperatorAccess,
  requirePlatformAdmin,
  requirePlatformStaff,
  requireSignedIn,
  safeToken,
  safeUuid,
} from "@/server/helpers"

export async function createOperator(formData: FormData) {
  await requireCsrf(formData, "/admin/operator")
  const { supabase } = await requirePlatformAdmin("/admin/operator")
  const brandName = String(formData.get("brand_name") || "").slice(0, 120)
  const slug =
    brandName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || `operator-${Date.now()}`
  const { error } = await supabase.from("operators").insert({
    legal_name: String(formData.get("legal_name") || "").slice(0, 160),
    brand_name: brandName,
    slug: `${slug}-${Math.random().toString(36).slice(2, 6)}`,
    status: "draft",
    email: String(formData.get("email") || "").slice(0, 160),
    phone: String(formData.get("phone") || "").slice(0, 40),
    description: String(formData.get("description") || "").slice(0, 2000),
  })
  if (error) go("/admin/operator", message(error))
  go("/admin/operator", undefined, "Profil operator dibuat. Undang akun pemilik saat sudah siap.")
}

export async function setOperatorStatus(formData: FormData) {
  await requireCsrf(formData, "/admin/operator")
  const { supabase } = await requirePlatformAdmin("/admin/operator")
  const id = safeUuid(formData.get("operator_id"))
  if (!id) go("/admin/operator", "Operator tidak valid.")
  const { error } = await supabase
    .from("operators")
    .update({
      status: String(formData.get("status") || "").slice(0, 40),
      status_reason: String(formData.get("status_reason") || "").slice(0, 400) || null,
    })
    .eq("id", id)
  if (error) go("/admin/operator", message(error))
  go("/admin/operator", undefined, "Status operator diperbarui dan tercatat di audit.")
}

export async function savePort(formData: FormData) {
  await requireCsrf(formData, "/admin/pelabuhan")
  const { supabase } = await requirePlatformStaff("/admin/pelabuhan")
  const { error } = await supabase.from("ports").insert({
    name: String(formData.get("name") || "").slice(0, 120),
    city: String(formData.get("city") || "").slice(0, 80),
    province: String(formData.get("province") || "").slice(0, 80),
    code: String(formData.get("code") || "").slice(0, 20) || null,
  })
  if (error) go("/admin/pelabuhan", message(error))
  go("/admin/pelabuhan", undefined, "Pelabuhan masuk ke master.")
}

export async function reviewPort(formData: FormData) {
  await requireCsrf(formData, "/admin/pelabuhan")
  const { supabase } = await requirePlatformStaff("/admin/pelabuhan")
  const id = safeUuid(formData.get("id"))
  if (!id) go("/admin/pelabuhan", "Pengajuan tidak valid.")
  const { error } = await supabase.rpc("review_port_request", {
    p_id: id,
    p_approve: formData.get("approve") === "yes",
    p_note: String(formData.get("note") || "").slice(0, 400),
  })
  if (error) go("/admin/pelabuhan", message(error))
  go("/admin/pelabuhan", undefined, "Pengajuan pelabuhan diproses.")
}

export async function saveCommission(formData: FormData) {
  await requireCsrf(formData, "/admin/komisi")
  const { supabase } = await requirePlatformStaff("/admin/komisi")
  const operator = safeUuid(formData.get("operator_id")) || null
  const { error } = await supabase.from("commission_rules").insert({
    operator_id: operator,
    commission_bps: Math.min(10_000, Math.max(0, Number(formData.get("commission_bps") || 0))),
    service_fee_bps: Math.min(10_000, Math.max(0, Number(formData.get("service_fee_bps") || 0))),
    service_fee_flat_idr: Math.min(1_000_000, Math.max(0, Number(formData.get("service_fee_flat_idr") || 0))),
    valid_from: String(formData.get("valid_from") || "").slice(0, 32),
  })
  if (error) go("/admin/komisi", message(error))
  go("/admin/komisi", undefined, "Aturan komisi baru berlaku untuk pesanan berikutnya.")
}

export async function reviewChange(formData: FormData) {
  await requireCsrf(formData, "/admin/perubahan")
  const { supabase } = await requirePlatformAdmin("/admin/perubahan")
  const id = safeUuid(formData.get("id"))
  if (!id) go("/admin/perubahan", "Pengajuan tidak valid.")
  const { error } = await supabase.rpc("review_change_request", {
    p_id: id,
    p_approve: formData.get("approve") === "yes",
    p_note: String(formData.get("note") || "").slice(0, 400),
  })
  if (error) go("/admin/perubahan", message(error))
  go("/admin/perubahan", undefined, "Keputusan perubahan disimpan dan pelanggan diberi notifikasi.")
}

export async function buildSettlement(formData: FormData) {
  await requireCsrf(formData, "/admin/settlement")
  const { supabase } = await requirePlatformAdmin("/admin/settlement")
  const operator = safeUuid(formData.get("operator_id"))
  if (!operator) go("/admin/settlement", "Operator tidak valid.")
  const { error } = await supabase.rpc("build_settlement", {
    p_operator: operator,
    p_start: String(formData.get("period_start") || "").slice(0, 32),
    p_end: String(formData.get("period_end") || "").slice(0, 32),
  })
  if (error) go("/admin/settlement", message(error))
  go("/admin/settlement", undefined, "Settlement disusun dari transaksi yang belum pernah dihitung.")
}

export async function markSettlementPaid(formData: FormData) {
  await requireCsrf(formData, "/admin/settlement")
  const { supabase } = await requirePlatformAdmin("/admin/settlement")
  const id = safeUuid(formData.get("id"))
  if (!id) go("/admin/settlement", "Settlement tidak valid.")
  const { error } = await supabase.rpc("mark_settlement_paid", {
    p_id: id,
    p_reference: String(formData.get("reference") || "").slice(0, 120),
    p_note: String(formData.get("note") || "").slice(0, 400),
  })
  if (error) go("/admin/settlement", message(error))
  go("/admin/settlement", undefined, "Transfer dicatat. Status baru sekarang sudah dibayar.")
}

export async function savePackage(formData: FormData) {
  const page = "/admin/paket"
  await requireCsrf(formData, page)
  const { supabase, user } = await requirePlatformStaff(page)
  const fresh: string[] = []
  const fail = async (text: string): Promise<never> => {
    if (fresh.length) await supabase.storage.from("content-media").remove([...new Set(fresh)])
    go(page, text)
  }
  const title = String(formData.get("title") || "").trim().slice(0, 160)
  if (!title) return await fail("Isi judul paket.")
  const cover = String(formData.get("cover_path") || "").trim()
  const raw = String(formData.get("media") || "[]")
  if (raw.length > 20000) return await fail("Media paket terlalu banyak.")
  let parsed: unknown = null
  try { parsed = JSON.parse(raw) } catch { return await fail("Media paket tidak valid.") }
  const media = parsePackageMedia(parsed)
  if (!media.ok) return await fail(media.error)
  const wanted = new Map<string, "photo" | "video">()
  if (cover) {
    if (mediaKind(cover) !== "photo") return await fail("Foto utama harus berupa gambar.")
    wanted.set(cover, "photo")
  }
  for (const item of media.items) {
    if (!item.path) continue
    const existing = wanted.get(item.path)
    if (existing && existing !== item.kind) return await fail("Jenis berkas tidak sesuai.")
    wanted.set(item.path, item.kind)
  }
  try {
    fresh.push(...await claimContentFiles(formData, supabase, user.id, wanted))
  } catch (error) {
    return await fail(error instanceof Error ? error.message : "Berkas tidak valid.")
  }
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)
  const inserted = await supabase.from("tour_packages").insert({
    operator_id: safeUuid(formData.get("operator_id")) || null,
    title,
    slug: `${slug || "paket"}-${crypto.randomUUID().slice(0, 8)}`,
    summary: String(formData.get("summary") || "").slice(0, 400),
    description: String(formData.get("description") || "").slice(0, 4000),
    price_idr: Math.min(50_000_000, Math.max(0, Number(formData.get("price_idr") || 0))),
    duration_label: String(formData.get("duration_label") || "").slice(0, 60),
    cover_path: cover || null,
    is_published: formData.get("is_published") === "on",
  }).select("id").single()
  if (inserted.error || !inserted.data) return await fail(message(inserted.error))
  if (media.items.length) {
    const rows = media.items.map((item, index) => ({ package_id: inserted.data.id, path: item.path, kind: item.kind, youtube_id: item.youtubeId, position: index }))
    const assets = await supabase.from("tour_package_media").insert(rows)
    if (assets.error) {
      await supabase.from("tour_packages").delete().eq("id", inserted.data.id)
      return await fail(message(assets.error))
    }
  }
  go(page, undefined, "Paket tersimpan di katalog yang sama dengan situs publik.")
}

export async function reviewDocument(formData: FormData) {
  await requireCsrf(formData, "/admin/operator")
  const { supabase } = await requirePlatformAdmin("/admin/operator")
  const id = safeUuid(formData.get("id"))
  if (!id) go("/admin/operator", "Dokumen tidak valid.")
  const { error } = await supabase.rpc("review_document", {
    p_id: id,
    p_status: String(formData.get("status") || "").slice(0, 40),
    p_note: String(formData.get("note") || "").slice(0, 400),
  })
  if (error) go("/admin/operator", message(error))
  go("/admin/operator", undefined, "Hasil pemeriksaan dokumen disimpan.")
}

export async function inviteMember(formData: FormData) {
  await requireCsrf(formData, "/operator/tim")
  const email = String(formData.get("email") || "").trim().toLowerCase()
  const operatorId = safeUuid(formData.get("operator_id"))
  if (!operatorId) go("/operator/tim", "Operator tidak valid.")
  const { supabase } = await requireOperatorAccess("/operator/tim", operatorId, "team")
  if (!email || !EMAIL_RE.test(email)) go("/operator/tim", "Email undangan tidak valid.")
  const inviteLimit = await enforceRateLimit(supabase, `invite:op:${operatorId}`, 5, 3600)
  if (!inviteLimit.ok) go("/operator/tim", inviteLimit.error)
  const { data, error } = await supabase.rpc("create_operator_invite", {
    p_operator: operatorId,
    p_email: email,
    p_role: String(formData.get("role") || "operator_staff").slice(0, 40),
  })
  if (error || !data) go("/operator/tim", message(error))
  const { data: operator } = await supabase.from("operators").select("brand_name").eq("id", operatorId).maybeSingle()
  const brandName = sanitizeEmailSubject(operator?.brand_name || brand.name)
  const link = `${appBaseUrl()}/undang/${data}`
  const sent = await sendResendEmail({
    to: email,
    subject: `Undangan tim ${brandName}`,
    html: inviteEmailHtml(brandName, link),
  })
  if (!sent.ok) go("/operator/tim", `Undangan dibuat, tetapi email gagal dikirim: ${sent.error}`)
  go("/operator/tim", undefined, `Undangan dikirim ke ${email}. Token tidak ditampilkan di halaman.`)
}

export async function acceptInvite(formData: FormData) {
  const token = safeToken(formData.get("token"))
  if (!token) go("/akun", "Undangan tidak valid.")
  await requireCsrf(formData, `/undang/${token}`)
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) go(`/masuk?next=${encodeURIComponent(`/undang/${token}`)}`)
  if (!user.email_confirmed_at) {
    await supabase.auth.signOut()
    go(`/masuk?next=${encodeURIComponent(`/undang/${token}`)}`, "Verifikasi email dulu sebelum menerima undangan.")
  }
  const { error } = await supabase.rpc("accept_operator_invite", { p_token: token })
  if (error) go(`/undang/${token}`, message(error))
  go("/operator", undefined, "Akun terhubung ke profil operator.")
}

export async function uploadDocument(formData: FormData) {
  await requireCsrf(formData, "/operator/profil")
  const operatorId = safeUuid(formData.get("operator_id"))
  if (!operatorId) go("/operator/profil", "Operator tidak valid.")
  const { supabase } = await requireOperatorAccess("/operator/profil", operatorId, "profile")
  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) go("/operator/profil", "Pilih berkas dokumen.")
  if (file.size > 10 * 1024 * 1024) go("/operator/profil", "Berkas terlalu besar (maks 10 MB).")
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 80) || "dokumen"
  const path = `${operatorId}/${crypto.randomUUID()}-${safeName}`
  const bytes = new Uint8Array(await file.arrayBuffer())
  const stored = await supabase.storage.from("operator-documents").upload(path, bytes, {
    contentType: file.type || "application/pdf",
  })
  if (stored.error) go("/operator/profil", stored.error.message)
  const { error } = await supabase.from("operator_documents").insert({
    operator_id: operatorId,
    doc_type: String(formData.get("doc_type") || "operasional").slice(0, 40),
    storage_path: path,
    file_name: safeName,
    uploaded_by: (await supabase.auth.getUser()).data.user?.id,
  })
  if (error) go("/operator/profil", message(error))
  go("/operator/profil", undefined, "Dokumen diunggah. Statusnya belum diperiksa, bukan terverifikasi.")
}
