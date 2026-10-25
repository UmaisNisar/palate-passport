import type { ReactNode } from "react"
import { Drawer } from "vaul"
import { X } from "lucide-react"
import { useIsDesktop } from "@/lib/hooks"
import { cn } from "@/lib/utils"

interface PanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  eyebrow?: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  /** Mobile sheet height; fixed so the sheet never jumps as content changes. */
  height?: "tall" | "medium"
  className?: string
  dismissible?: boolean
}

/**
 * The one container for focused tasks: a bottom sheet on phones (thumb-reachable, swipe to
 * dismiss) and a right-hand drawer on larger screens. Fixed size; content scrolls inside.
 */
export function Panel({ open, onOpenChange, title, eyebrow, description, children, footer, height = "tall", className, dismissible = true }: PanelProps) {
  const desktop = useIsDesktop()
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} direction={desktop ? "right" : "bottom"} dismissible={dismissible} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-[rgb(10_16_28/0.42)] backdrop-blur-[2px]" />
        <Drawer.Content
          aria-describedby={undefined}
          className={cn(
            "fixed z-50 flex flex-col bg-paper text-ink outline-none",
            desktop
              ? "inset-y-3 right-3 w-[min(480px,calc(100vw-24px))] rounded-2xl border border-rule shadow-[0_30px_80px_-30px_rgb(var(--shadow-ink)/0.6)]"
              : cn("inset-x-0 bottom-0 rounded-t-[22px] border-t border-rule", height === "tall" ? "h-[92dvh]" : "h-[68dvh]"),
            className,
          )}
        >
          {!desktop && <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-rule-strong" aria-hidden />}
          <header className="flex shrink-0 items-start gap-4 px-5 pt-4 pb-3 lg:px-7 lg:pt-6">
            <div className="min-w-0 flex-1">
              {eyebrow && <div className="label-mono mb-1.5">{eyebrow}</div>}
              <Drawer.Title className="display-md">{title}</Drawer.Title>
              {description && <Drawer.Description className="mt-1.5 text-[14px] text-ink-2">{description}</Drawer.Description>}
            </div>
            {dismissible && (
              <Drawer.Close className="-mr-1.5 grid size-9 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink" aria-label="Close">
                <X className="size-[18px]" />
              </Drawer.Close>
            )}
          </header>
          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 lg:px-7" data-vaul-no-drag={desktop ? undefined : true}>
            {children}
          </div>
          {footer && <footer className="safe-bottom shrink-0 border-t border-rule bg-paper px-5 pt-3 pb-3 lg:px-7 lg:pb-5">{footer}</footer>}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
