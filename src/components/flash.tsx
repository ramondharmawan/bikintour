export function Flash({ error, ok }: { error?: string; ok?: string }) {
  if (!error && !ok) return null
  return (
    <p className={error ? "rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm" : "rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"}>
      {error ?? ok}
    </p>
  )
}
