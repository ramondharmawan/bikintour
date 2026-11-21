import Link from "next/link"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { signUp } from "@/server/actions"

export default async function SignUpPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-12">
      <h1 className="font-display text-4xl">Buat akun pelanggan</h1>
      <p className="text-sm text-muted-foreground">Akun ini untuk memesan. Untuk menjual tiket, ajukan profil mitra setelah masuk. Tidak ada kata sandi bawaan.</p>
      <Flash error={query.error} ok={query.ok} />
      <p className="text-sm text-muted-foreground">Kami mengirim tautan verifikasi lewat Resend. Email harus dikonfirmasi sebelum masuk.</p>
      <form action={signUp} className="space-y-3 rounded-2xl border bg-card p-4">
        <Label htmlFor="full_name">Nama</Label>
        <Input id="full_name" name="full_name" required />
        <Label htmlFor="phone">Telepon</Label>
        <Input id="phone" name="phone" required />
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" required />
        <Label htmlFor="password">Kata sandi</Label>
        <Input id="password" name="password" type="password" required minLength={8} />
        <Button type="submit" className="w-full">Daftar</Button>
      </form>
      <p className="text-sm">Sudah punya akun? <Link className="underline" href="/masuk">Masuk</Link> · <Link className="underline" href="/daftar/mitra">Daftar jadi operator</Link></p>
    </div>
  )
}
