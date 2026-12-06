import { Receipt, RefreshCw, ShieldCheck } from 'lucide-react'
import type { EntryTyp } from '../lib/db'
import { daysLabel, daysUntil, deadlineStatus } from '../lib/dates'

export const TYP_LABEL: Record<EntryTyp, string> = { quittung: 'Quittung', garantie: 'Garantie', abo: 'Abo/Vertrag' }
export const TYP_ICON = { quittung: Receipt, garantie: ShieldCheck, abo: RefreshCw } as const
export const TYP_COLOR: Record<EntryTyp, string> = {
  quittung: 'bg-sky-500/15 text-sky-300',
  garantie: 'bg-violet-500/15 text-violet-300',
  abo: 'bg-amber-500/15 text-amber-300',
}
export const START_LABEL: Record<EntryTyp, string> = { quittung: 'Kaufdatum', garantie: 'Kaufdatum', abo: 'Startdatum' }
export const END_LABEL: Record<EntryTyp, string> = { quittung: 'Rückgabe bis', garantie: 'Garantie bis', abo: 'Kündigen bis' }

export function TypBadge({ typ }: { typ: EntryTyp }) {
  const Icon = TYP_ICON[typ]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${TYP_COLOR[typ]}`}>
      <Icon className="size-3.5" /> {TYP_LABEL[typ]}
    </span>
  )
}

export function DaysBadge({ iso }: { iso: string | null }) {
  const st = deadlineStatus(iso)
  if (st === 'none') return null
  const n = daysUntil(iso!)
  const cls =
    st === 'overdue' ? 'bg-red-500/20 text-red-300' : st === 'soon' ? 'bg-amber-400/20 text-amber-200' : 'bg-white/5 text-muted'
  const text = st === 'overdue' ? `abgelaufen ${daysLabel(n)}` : daysLabel(n)
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${cls}`}>{text}</span>
}
