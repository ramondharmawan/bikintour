"use client"

import * as React from "react"
import { useFormStatus } from "react-dom"
import { cva, type VariantProps } from "class-variance-authority"
import { LoaderCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.98] active:brightness-95 disabled:pointer-events-none disabled:opacity-70 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40",
        outline:
          "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost:
          "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  type,
  disabled,
  onClick,
  children,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const { pending } = useFormStatus()
  const [navPending, setNavPending] = React.useState(false)
  const sawAction = React.useRef(false)
  const isSubmit = type === "submit"
  const busy = isSubmit && !asChild && (pending || navPending)

  React.useEffect(() => {
    if (!isSubmit) return
    if (pending) sawAction.current = true
    else if (sawAction.current) {
      sawAction.current = false
      setNavPending(false)
    }
  }, [pending, isSubmit])

  React.useEffect(() => {
    if (!isSubmit) return
    const clear = () => setNavPending(false)
    window.addEventListener("pageshow", clear)
    return () => window.removeEventListener("pageshow", clear)
  }, [isSubmit])

  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      {...props}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-pending={busy ? "true" : undefined}
      type={asChild ? undefined : type}
      disabled={asChild ? undefined : disabled || busy}
      aria-busy={busy || undefined}
      className={cn(buttonVariants({ variant, size, className }), busy && "cursor-wait")}
      onClick={(event) => {
        onClick?.(event)
        if (!isSubmit || asChild || event.defaultPrevented) return
        const form = event.currentTarget.form
        if (!form) return
        const action = form.getAttribute("action") || ""
        const native = action.startsWith("/") || action.startsWith("http")
        if (!native) return
        // setTimeout, bukan microtask: microtask menonaktifkan tombol sebelum
        // browser mengirim formulir, lalu ikon berputar tanpa permintaan masuk.
        window.setTimeout(() => {
          if (!form.isConnected || !form.checkValidity()) return
          setNavPending(true)
        }, 0)
      }}
    >
      {asChild ? (
        children
      ) : (
        <>
          {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
          {children}
        </>
      )}
    </Comp>
  )
}

export { Button, buttonVariants }
