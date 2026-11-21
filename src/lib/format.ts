const idr = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
})

export function rupiah(value: number | null | undefined) {
  return idr.format(value ?? 0)
}

export function whenWita(value: string | null | undefined) {
  if (!value) return "—"
  return (
    new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Makassar",
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value)) + " WITA"
  )
}

export function witaInputToIso(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return ""
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(trimmed)) return new Date(trimmed).toISOString()
  const withSeconds = trimmed.length === 16 ? `${trimmed}:00` : trimmed
  return new Date(`${withSeconds}+08:00`).toISOString()
}

export function dateWita(value: string | null | undefined) {
  if (!value) return "—"
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Makassar",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value))
}

export const statusLabel: Record<string, string> = {
  draft: "Draf",
  pending_review: "Menunggu tinjauan",
  approved: "Disetujui",
  rejected: "Ditolak",
  suspended: "Ditangguhkan",
  published: "Terbit",
  boarding: "Boarding",
  departed: "Berangkat",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  rescheduled: "Diubah",
  pending_payment: "Menunggu bayar",
  paid: "Lunas",
  expired: "Kedaluwarsa",
  refunded: "Refund",
  partially_refunded: "Refund sebagian",
  unpaid: "Belum bayar",
  pending: "Menunggu",
  issued: "Terbit",
  checked_in: "Sudah check-in",
  no_show: "Tidak hadir",
  uploaded: "Diunggah, belum diperiksa",
  under_review: "Sedang diperiksa",
  verified: "Sudah diperiksa admin",
  ready: "Siap cair",
  void: "Batal",
  adult: "Dewasa",
  child: "Anak",
  infant: "Bayi",
  operator_owner: "Pemilik operator",
  operator_staff: "Staf operator",
  platform_admin: "Admin platform",
  platform_staff: "Staf platform",
  customer: "Pelanggan",
  schedule_change: "Ubah jadwal",
  departure_cancel: "Batalkan keberangkatan",
  applied: "Diterapkan",
}

export function label(value: string | null | undefined) {
  if (!value) return "—"
  return statusLabel[value] ?? value
}
