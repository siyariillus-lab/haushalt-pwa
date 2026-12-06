import type { Entry } from './db'

export const WARN_DAYS = 14
/** Überfällige Einträge werden so lange im Banner angezeigt. */
export const OVERDUE_DAYS = 30

/** Heutiges Datum als YYYY-MM-DD in lokaler Zeit. */
export function todayISO(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function isoToUTC(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

export function isValidISODate(iso: string | null | undefined): iso is string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** Tage von heute bis zum Datum (0 = heute, negativ = vorbei). */
export function daysUntil(iso: string, today: string = todayISO()): number {
  return Math.round((isoToUTC(iso) - isoToUTC(today)) / 86_400_000)
}

/** dd.MM.yyyy */
export function formatDate(iso: string | null | undefined): string {
  if (!isValidISODate(iso)) return ''
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}

export type DeadlineStatus = 'overdue' | 'soon' | 'later' | 'none'

export function deadlineStatus(iso: string | null, today: string = todayISO()): DeadlineStatus {
  if (!isValidISODate(iso)) return 'none'
  const n = daysUntil(iso, today)
  if (n < 0) return 'overdue'
  if (n <= WARN_DAYS) return 'soon'
  return 'later'
}

/** Innerhalb der nächsten 14 Tage (inkl. heute). */
export function isDueSoon(iso: string | null, today: string = todayISO()): boolean {
  return deadlineStatus(iso, today) === 'soon'
}

/** Kürzlich abgelaufen (innerhalb OVERDUE_DAYS). */
export function isRecentlyOverdue(iso: string | null, today: string = todayISO()): boolean {
  if (!isValidISODate(iso)) return false
  const n = daysUntil(iso, today)
  return n < 0 && n >= -OVERDUE_DAYS
}

export function daysLabel(n: number): string {
  if (n === 0) return 'heute'
  if (n === 1) return 'morgen'
  if (n === -1) return 'seit gestern'
  if (n < 0) return `seit ${-n} Tagen`
  return `in ${n} Tagen`
}

export function summarizeDeadlines(entries: Pick<Entry, 'ablaufDatum'>[], today: string = todayISO()) {
  let soon = 0
  let overdue = 0
  for (const e of entries) {
    if (isDueSoon(e.ablaufDatum, today)) soon++
    else if (isRecentlyOverdue(e.ablaufDatum, today)) overdue++
  }
  return { soon, overdue }
}

/**
 * Sortierung: kürzlich überfällige zuerst, dann bevorstehende Fristen (nächste zuerst),
 * danach alle übrigen nach Neuheit (Kaufdatum, sonst Erfassung).
 */
export function sortEntries<T extends Pick<Entry, 'ablaufDatum' | 'startDatum' | 'createdAt'>>(
  entries: T[],
  today: string = todayISO(),
): T[] {
  const rank = (e: T) => {
    if (isRecentlyOverdue(e.ablaufDatum, today)) return 0
    if (isValidISODate(e.ablaufDatum) && daysUntil(e.ablaufDatum, today) >= 0) return 1
    return 2
  }
  const newest = (e: T) => (isValidISODate(e.startDatum) ? isoToUTC(e.startDatum) : 0) || e.createdAt
  return [...entries].sort((a, b) => {
    const ra = rank(a)
    const rb = rank(b)
    if (ra !== rb) return ra - rb
    if (ra < 2) return a.ablaufDatum!.localeCompare(b.ablaufDatum!)
    const n = newest(b) - newest(a)
    return n !== 0 ? n : b.createdAt - a.createdAt
  })
}
