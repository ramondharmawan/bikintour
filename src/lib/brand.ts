export const brand = {
  name: "BikinTour",
  legalName: "BikinTour",
  tagline: "Tiket boat dan paket tour antar pulau",
  description:
    "Marketplace tiket boat dan paket tour. Pembayaran pelanggan diterima platform. Hak operator dihitung terpisah dan dicairkan lewat settlement manual.",
  supportEmail: "halo@bikintour.com",
  supportPhone: "+62 811 3800 1908",
  whatsapp: "6281138001908",
  city: "Makassar",
  hours: "Setiap hari, 08.00–20.00 WITA",
  instagram: "@bikintour",
} as const

export const pricingModel = {
  currency: "IDR",
  rounding: "Setengah ke atas pada rupiah: (nominal × basis poin + 5000) / 10000.",
  commission:
    "Komisi platform dipotong dari harga dasar operator. Komisi tidak ditambahkan diam-diam ke tagihan pelanggan.",
  serviceFee:
    "Biaya layanan pelanggan ditampilkan di checkout dan dibayar di atas harga dasar. Biaya ini pendapatan platform, bukan hak operator.",
  payable: "Hak pembayaran operator = harga dasar − komisi, lalu ditambah atau dikurangi penyesuaian refund.",
  payout:
    "Untuk MVP, pembayaran pelanggan masuk ke platform. Pencairan ke operator dicatat manual setelah admin mengisi referensi transfer. Tidak ada payout otomatis.",
} as const
