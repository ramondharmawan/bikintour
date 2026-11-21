"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"

type Props = {
  cities: string[]
  defaults: {
    jenis?: string
    asal?: string
    tujuan?: string
    tanggal?: string
    tanggal_pulang?: string
  }
}

export function ScheduleSearchForm({ cities, defaults }: Props) {
  const [jenis, setJenis] = useState(defaults.jenis === "pp" ? "pp" : "sj")
  const [asal, setAsal] = useState(defaults.asal ?? "")
  const [tujuan, setTujuan] = useState(defaults.tujuan ?? "")
  const [tanggal, setTanggal] = useState(defaults.tanggal ?? "")
  const [tanggalPulang, setTanggalPulang] = useState(defaults.tanggal_pulang ?? "")

  const minReturn = useMemo(() => tanggal || undefined, [tanggal])

  function swapCities() {
    setAsal(tujuan)
    setTujuan(asal)
  }

  return (
    <form className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Jenis pembelian">
        <button
          type="button"
          onClick={() => setJenis("sj")}
          className={`rounded-md px-4 py-2 text-sm transition ${
            jenis === "sj" ? "bg-sea text-primary-foreground" : "border bg-background hover:bg-secondary"
          }`}
        >
          Sekali jalan
        </button>
        <button
          type="button"
          onClick={() => setJenis("pp")}
          className={`rounded-md px-4 py-2 text-sm transition ${
            jenis === "pp" ? "bg-sea text-primary-foreground" : "border bg-background hover:bg-secondary"
          }`}
        >
          Pulang-pergi
        </button>
        <input type="hidden" name="jenis" value={jenis} />
      </div>

      <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr]">
        <div>
          <Label htmlFor="asal">Dari</Label>
          <select
            id="asal"
            name="asal"
            value={asal}
            onChange={(event) => setAsal(event.target.value)}
            className="mt-1 h-11 w-full rounded-md border bg-background px-3"
          >
            <option value="">Semua kota</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end justify-center pb-0.5">
          <Button type="button" variant="outline" className="h-11 w-11 px-0" onClick={swapCities} aria-label="Tukar kota">
            ⇄
          </Button>
        </div>
        <div>
          <Label htmlFor="tujuan">Ke</Label>
          <select
            id="tujuan"
            name="tujuan"
            value={tujuan}
            onChange={(event) => setTujuan(event.target.value)}
            className="mt-1 h-11 w-full rounded-md border bg-background px-3"
          >
            <option value="">Semua kota</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className={`grid gap-3 ${jenis === "pp" ? "md:grid-cols-2" : "md:grid-cols-1 max-w-sm"}`}>
        <div>
          <Label htmlFor="tanggal">Tanggal pergi</Label>
          <input
            id="tanggal"
            type="date"
            name="tanggal"
            value={tanggal}
            onChange={(event) => {
              const next = event.target.value
              setTanggal(next)
              if (tanggalPulang && next && tanggalPulang < next) setTanggalPulang(next)
            }}
            className="mt-1 h-11 w-full rounded-md border bg-background px-3"
          />
        </div>
        {jenis === "pp" ? (
          <div>
            <Label htmlFor="tanggal_pulang">Tanggal pulang</Label>
            <input
              id="tanggal_pulang"
              type="date"
              name="tanggal_pulang"
              min={minReturn}
              value={tanggalPulang}
              onChange={(event) => setTanggalPulang(event.target.value)}
              required
              className="mt-1 h-11 w-full rounded-md border bg-background px-3"
            />
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="h-11 min-w-28 bg-coral text-white hover:bg-coral/90">
          Cari jadwal
        </Button>
        <p className="text-sm text-muted-foreground">
          {jenis === "pp"
            ? "Pilih tiket pergi dulu, lalu pilih tiket pulang. Boleh beda operator."
            : "Pesan satu arah; pulang bisa ditambah di halaman berikutnya."}
        </p>
      </div>
    </form>
  )
}
