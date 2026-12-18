import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, BellRing, ChevronRight, FileText, Plus, Search, X } from 'lucide-react'
import { db, type Entry, type EntryTyp } from '../lib/db'
import { formatCHF } from '../lib/money'
import { formatDate, isDueSoon, isRecentlyOverdue, sortEntries, summarizeDeadlines, todayISO } from '../lib/dates'
import { DaysBadge, END_LABEL, TypBadge } from '../components/entryMeta'
import { EntryForm } from '../components/EntryForm'
import { EntryDetail } from '../components/EntryDetail'
import { useObjectUrl } from '../components/useObjectUrl'
import { inputCls } from '../components/ui'

type Filter = 'alle' | EntryTyp | 'faellig' | 'ueberfaellig'

const CHIPS: { id: Filter; label: string }[] = [
  { id: 'alle', label: 'Alle' },
  { id: 'abo', label: 'Abos' },
  { id: 'garantie', label: 'Garantien' },
  { id: 'quittung', label: 'Quittungen' },
]

export function EntriesTab() {
  const entries = useLiveQuery(() => db.entries.toArray(), [])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('alle')
  const [creating, setCreating] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)
  const today = todayISO()

  const summary = useMemo(() => summarizeDeadlines(entries ?? [], today), [entries, today])

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('de-CH')
    let list = entries ?? []
    if (filter === 'faellig') list = list.filter((e) => isDueSoon(e.ablaufDatum, today))
    else if (filter === 'ueberfaellig') list = list.filter((e) => isRecentlyOverdue(e.ablaufDatum, today))
    else if (filter !== 'alle') list = list.filter((e) => e.typ === filter)
    if (q) list = list.filter((e) => `${e.titel}\n${e.notizen}\n${e.ocrText ?? ''}`.toLocaleLowerCase('de-CH').includes(q))
    return sortEntries(list, today)
  }, [entries, query, filter, today])

  const jump = (f: Filter) => {
    setFilter((cur) => (cur === f ? 'alle' : f))
    document.getElementById('main')?.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="px-4 pb-28">
      {/* Warnungen */}
      {(summary.overdue > 0 || summary.soon > 0) && (
        <div className="mt-3 flex flex-col gap-2">
          {summary.overdue > 0 && (
            <button
              onClick={() => jump('ueberfaellig')}
              className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 text-left active:opacity-80 ${
                filter === 'ueberfaellig' ? 'border-red-400 bg-red-500/25' : 'border-red-500/40 bg-red-500/15'
              }`}
            >
              <AlertTriangle className="size-6 flex-none text-red-300" />
              <span className="flex-1 text-[15px] font-medium text-red-100">
                {summary.overdue === 1 ? '1 Frist ist abgelaufen' : `${summary.overdue} Fristen sind abgelaufen`}
                <span className="block text-xs font-normal text-red-200/70">in den letzten 30 Tagen</span>
              </span>
              {filter === 'ueberfaellig' ? <X className="size-5 text-red-200" /> : <ChevronRight className="size-5 text-red-200" />}
            </button>
          )}
          {summary.soon > 0 && (
            <button
              onClick={() => jump('faellig')}
              className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 text-left active:opacity-80 ${
                filter === 'faellig' ? 'border-amber-300 bg-amber-400/25' : 'border-amber-400/40 bg-amber-400/15'
              }`}
            >
              <BellRing className="size-6 flex-none text-amber-200" />
              <span className="flex-1 text-[15px] font-medium text-amber-50">
                {summary.soon === 1 ? '1 Frist läuft' : `${summary.soon} Fristen laufen`} in den nächsten 14 Tagen ab
              </span>
              {filter === 'faellig' ? <X className="size-5 text-amber-200" /> : <ChevronRight className="size-5 text-amber-200" />}
            </button>
          )}
        </div>
      )}

      {/* Suche + Filter */}
      <div className="sticky top-0 z-10 -mx-4 bg-bg/95 px-4 pt-3 pb-2 backdrop-blur">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Suchen in Titel, Notizen, Belegtext"
            aria-label="Suchen"
            className={`${inputCls} pr-14 pl-12 [&::-webkit-search-cancel-button]:hidden`}
          />
          {query && (
            <button aria-label="Suche löschen" onClick={() => setQuery('')} className="absolute inset-y-0 right-0 grid w-14 place-items-center text-muted">
              <X className="size-5" />
            </button>
          )}
        </div>
        <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4" role="tablist" aria-label="Filter">
          {CHIPS.map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={filter === c.id}
              onClick={() => setFilter(c.id)}
              className={`min-h-12 flex-none rounded-full border px-4 text-[15px] font-medium ${
                filter === c.id ? 'border-accent bg-accent text-bg' : 'border-line bg-surface text-white active:bg-surface-2'
              }`}
            >
              {c.label}
            </button>
          ))}
          {(filter === 'faellig' || filter === 'ueberfaellig') && (
            <button
              onClick={() => setFilter('alle')}
              className="flex min-h-12 flex-none items-center gap-1 rounded-full border border-amber-300 bg-amber-400/20 px-4 text-[15px] font-medium text-amber-100"
            >
              {filter === 'faellig' ? 'Fällig (14 Tage)' : 'Abgelaufen'} <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      {/* Liste */}
      {entries && entries.length === 0 && (
        <div className="mt-10 flex flex-col items-center gap-3 text-center text-muted">
          <FileText className="size-14 opacity-50" />
          <p className="text-[15px]">
            Noch keine Quittungen, Garantien oder Abos.
            <br />
            Tippe unten rechts auf <b className="text-white">+</b>, um den ersten Eintrag zu erfassen.
          </p>
        </div>
      )}
      {entries && entries.length > 0 && visible.length === 0 && <p className="mt-8 text-center text-muted">Keine Treffer.</p>}
      <ul className="mt-2 flex flex-col gap-2">
        {visible.map((e) => (
          <li key={e.id}>
            <EntryCard entry={e} onOpen={() => setDetailId(e.id)} />
          </li>
        ))}
      </ul>

      {/* FAB */}
      <button
        aria-label="Neuer Eintrag"
        onClick={() => setCreating(true)}
        className="fixed right-4 z-30 grid size-16 place-items-center rounded-full bg-accent text-bg shadow-xl shadow-black/50 active:scale-95 active:bg-accent-strong"
        style={{ bottom: 'calc(var(--sab) + 84px)', right: 'calc(var(--sar) + 16px)' }}
      >
        <Plus className="size-8" strokeWidth={2.5} />
      </button>

      {creating && <EntryForm entry={null} onClose={() => setCreating(false)} />}
      {detailId && <EntryDetail id={detailId} onClose={() => setDetailId(null)} />}
    </div>
  )
}

function EntryCard({ entry, onOpen }: { entry: Entry; onOpen: () => void }) {
  const photo = useLiveQuery(() => (entry.photoIds[0] ? db.photos.get(entry.photoIds[0]) : undefined), [entry.photoIds[0]])
  const url = useObjectUrl(photo?.blob)
  return (
    <button onClick={onOpen} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left active:bg-surface-2">
      <div className="grid size-16 flex-none place-items-center overflow-hidden rounded-xl bg-surface-2">
        {url ? <img src={url} alt="" className="size-full object-cover" /> : <FileText className="size-7 text-muted/60" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{entry.titel}</span>
          {entry.betrag != null && <span className="flex-none text-[15px] font-semibold tabular-nums">{formatCHF(entry.betrag)}</span>}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <TypBadge typ={entry.typ} />
          <DaysBadge iso={entry.ablaufDatum} />
        </div>
        <div className="mt-1.5 truncate text-sm text-muted">
          {entry.ablaufDatum
            ? `${END_LABEL[entry.typ]} ${formatDate(entry.ablaufDatum)}`
            : entry.startDatum
              ? formatDate(entry.startDatum)
              : ''}
          {entry.photoIds.length > 1 && ` · ${entry.photoIds.length} Fotos`}
        </div>
      </div>
    </button>
  )
}
