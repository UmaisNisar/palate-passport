import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-[background-color,border-color,color,transform,box-shadow] duration-200 ease-[var(--ease-ink)] outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta active:translate-y-px disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-terracotta text-primary-foreground hover:bg-terracotta-deep shadow-[0_1px_0_rgb(0_0_0/0.08),inset_0_1px_0_rgb(255_255_255/0.12)]",
        ink: "bg-ink text-paper hover:bg-ink/88",
        outline: "border border-rule-strong bg-transparent text-ink hover:border-ink/40 hover:bg-paper-2/60",
        secondary: "bg-paper-2 text-ink hover:bg-rule/70",
        ghost: "text-ink-2 hover:bg-paper-2 hover:text-ink",
        cover: "border border-cover-ink/20 bg-cover-ink/5 text-cover-ink hover:bg-cover-ink/12",
        destructive: "border border-destructive/30 bg-transparent text-destructive hover:bg-destructive/10",
        link: "rounded-none px-0 text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink",
      },
      size: {
        default: "h-10 px-4 text-[14px]",
        sm: "h-8 px-3 text-[13px] [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-12 px-6 text-[15px]",
        icon: "size-10",
        "icon-sm": "size-8",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button"
  return <Comp data-slot="button" data-variant={variant} className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
