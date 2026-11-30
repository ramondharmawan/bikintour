export function BrandLoader() {
  return (
    <div className="brand-loader fixed inset-0 z-[80] grid place-items-center bg-background/90" role="status" aria-live="polite">
      <p className="sr-only">Memuat</p>
      <span className="grid justify-items-center gap-3">
        <img src="/brand/bikintour-mark.svg" width={76} height={76} alt="" className="brand-loader-mark" />
        <span className="brand-loader-word font-display text-[2rem] leading-none tracking-tight text-sea">Bikin<span className="text-coral">Tour</span></span>
      </span>
    </div>
  )
}
