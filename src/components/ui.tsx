import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useBackClose } from '../lib/back'

/* ---------- Toast ---------- */

type Toast = { id: number; message: string; actionLabel?: string; onAction?: () => void; tone?: 'info' | 'error' }
type ToastApi = { show: (t: Omit<Toast, 'id'>) => void }
const ToastCtx = createContext<ToastApi>({ show: () => {} })
export const useToast = () => useContext(ToastCtx)

/* ---------- Confirm ---------- */

type ConfirmOpts = { title: string; message?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean }
type ConfirmApi = (o: ConfirmOpts) => Promise<boolean>
const ConfirmCtx = createContext<ConfirmApi>(async () => false)
export const useConfirm = () => useContext(ConfirmCtx)

export function UIProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const seq = useRef(0)

  const show = useCallback((t: Omit<Toast, 'id'>) => {
    window.clearTimeout(timer.current)
    const id = ++seq.current
    setToast({ ...t, id })
    timer.current = window.setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), t.onAction ? 6000 : 3000)
  }, [])

  const [confirm, setConfirm] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const ask = useCallback<ConfirmApi>((o) => new Promise((resolve) => setConfirm({ ...o, resolve })), [])
  const answer = (v: boolean) => {
    confirm?.resolve(v)
    setConfirm(null)
  }
  useBackClose(!!confirm, () => answer(false))

  return (
    <ToastCtx.Provider value={{ show }}>
      <ConfirmCtx.Provider value={ask}>
        {children}
        {toast && (
          <div
            className="pointer-events-none fixed inset-x-0 z-[70] flex justify-center px-3"
            style={{ bottom: 'calc(var(--sab) + 88px)' }}
          >
            <div
              key={toast.id}
              role="status"
              className={`anim-toast pointer-events-auto flex min-h-14 w-full max-w-md items-center gap-2 rounded-2xl border px-4 shadow-2xl ${
                toast.tone === 'error' ? 'border-red-800 bg-red-950 text-red-100' : 'border-line bg-surface-2'
              }`}
            >
              <span className="flex-1 py-3 text-[15px] leading-snug">{toast.message}</span>
              {toast.onAction && (
                <button
                  className="-mr-2 min-h-12 rounded-full px-4 font-semibold text-accent active:bg-white/10"
                  onClick={() => {
                    toast.onAction?.()
                    setToast(null)
                  }}
                >
                  {toast.actionLabel ?? 'Rückgängig'}
                </button>
              )}
            </div>
          </div>
        )}
        {confirm && (
          <div className="anim-fade-in fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-3 pb-safe sm:items-center" onClick={() => answer(false)}>
            <div
              role="alertdialog"
              aria-modal="true"
              className="anim-slide-up mb-3 w-full max-w-md rounded-3xl border border-line bg-surface p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-lg font-semibold">{confirm.title}</h2>
              {confirm.message && <p className="mt-2 text-[15px] leading-relaxed text-muted">{confirm.message}</p>}
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button className="min-h-14 rounded-full bg-surface-2 font-medium active:bg-line" onClick={() => answer(false)}>
                  {confirm.cancelLabel ?? 'Abbrechen'}
                </button>
                <button
                  autoFocus
                  className={`min-h-14 rounded-full font-semibold ${confirm.danger ? 'bg-red-600 text-white active:bg-red-700' : 'bg-accent text-bg active:bg-accent-strong'}`}
                  onClick={() => answer(true)}
                >
                  {confirm.confirmLabel ?? 'OK'}
                </button>
              </div>
            </div>
          </div>
        )}
      </ConfirmCtx.Provider>
    </ToastCtx.Provider>
  )
}

/* ---------- Sheet (Vollbild) ---------- */

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  headerRight,
  z = 40,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  headerRight?: ReactNode
  z?: number
}) {
  useBackClose(open, onClose)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="anim-slide-up fixed inset-0 flex flex-col bg-bg px-safe" style={{ zIndex: z }} role="dialog" aria-modal="true" aria-label={title}>
      <header className="pt-safe flex-none border-b border-line bg-bg/95">
        <div className="flex h-16 items-center gap-1 px-2">
          <button aria-label="Schliessen" className="grid size-14 place-items-center rounded-full active:bg-white/10" onClick={onClose}>
            <X className="size-7" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
          {headerRight}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      {footer && <div className="pb-safe flex-none border-t border-line bg-surface/95 px-4 pt-3">{footer}<div className="h-3" /></div>}
    </div>
  )
}

/* ---------- Kleinteile ---------- */

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6">
      <div className="mb-2 flex min-h-12 items-center justify-between px-1">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  )
}

export function Field({ label, children, hint, badge }: { label: string; children: ReactNode; hint?: string; badge?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-2 text-sm font-medium text-muted">
        {label}
        {badge}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

export const inputCls =
  'block min-h-14 w-full rounded-full border border-line bg-surface px-5 text-base text-white placeholder:text-muted/70 outline-none focus:border-accent focus:ring-2 focus:ring-accent/30'
