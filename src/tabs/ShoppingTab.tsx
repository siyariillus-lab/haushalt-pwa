import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronDown, Circle, CircleCheck, Plus, ShoppingBasket, Star, Trash2, X } from 'lucide-react'
import { db, type FrequentItem, type ShoppingItem } from '../lib/db'
import { addParsed, addShoppingItem, clearDone, deleteItem, restoreItems, toggleFrequent, toggleItem, type AddResult } from '../lib/shopping'
import { normalizeKey, parseQuantity } from '../lib/quantity'
import { Section, inputCls, useToast } from '../components/ui'

const FREQ_LIMIT = 24

export function ShoppingTab() {
  const items = useLiveQuery(() => db.shoppingItems.toArray(), [])
  const frequent = useLiveQuery(() => db.frequentItems.toArray(), [])
  const toast = useToast()
  const [text, setText] = useState('')
  const [freqOpen, setFreqOpen] = useState(() => localStorage.getItem('freqOpen') !== '0')
  const [showAllFreq, setShowAllFreq] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const active = useMemo(() => (items ?? []).filter((i) => i.done === 0).sort((a, b) => b.createdAt - a.createdAt), [items])
  const done = useMemo(() => (items ?? []).filter((i) => i.done === 1).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)), [items])
  const freqKeys = useMemo(() => new Set((frequent ?? []).map((f) => f.key)), [frequent])
  const activeKeys = useMemo(() => new Set(active.map((i) => i.key)), [active])
  const freqSorted = useMemo(
    () => [...(frequent ?? [])].sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed),
    [frequent],
  )

  const suggestions = useMemo(() => {
    const q = normalizeKey(parseQuantity(text).name || text)
    if (!q) return []
    return freqSorted
      .filter((f) => f.key !== q && f.key.includes(q) && !activeKeys.has(f.key))
      .sort((a, b) => Number(b.key.startsWith(q)) - Number(a.key.startsWith(q)))
      .slice(0, 5)
  }, [text, freqSorted, activeKeys])

  function feedback(r: AddResult) {
    if (r.status === 'merged') toast.show({ message: `«${r.name}» ist schon auf der Liste – Menge aktualisiert.` })
    else if (r.status === 'reopened') toast.show({ message: `«${r.name}» wieder auf die Liste gesetzt.` })
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault()
    if (!text.trim()) {
      inputRef.current?.focus()
      return
    }
    const r = await addShoppingItem(text)
    setText('')
    feedback(r)
    inputRef.current?.focus()
  }

  async function addFrequent(f: FrequentItem, fromSuggestion = false) {
    const menge = fromSuggestion ? parseQuantity(text).menge : null
    const r = await addParsed(f.name, menge)
    if (fromSuggestion) {
      setText('')
      inputRef.current?.focus()
    }
    feedback(r)
  }

  async function checkOff(item: ShoppingItem) {
    if (item.done) return toggleItem(item)
    const removed = await deleteItem(item.id)
    if (removed) toast.show({ message: `«${removed.name}» erledigt`, onAction: () => void restoreItems([removed]) })
  }

  async function remove(item: ShoppingItem) {
    const removed = await deleteItem(item.id)
    if (removed)
      toast.show({ message: `«${removed.name}» entfernt`, onAction: () => void restoreItems([removed]) })
  }

  async function removeDone() {
    const removed = await clearDone()
    if (removed.length)
      toast.show({
        message: `${removed.length} erledigte${removed.length === 1 ? 'r Artikel' : ' Artikel'} gelöscht`,
        onAction: () => void restoreItems(removed),
      })
  }

  async function removeFrequent(f: FrequentItem) {
    await db.frequentItems.delete(f.key)
    toast.show({ message: `«${f.name}» aus «Oft gekauft» entfernt`, onAction: () => void db.frequentItems.put(f) })
  }

  async function toggleStar(item: ShoppingItem) {
    const saved = await toggleFrequent(item.name)
    toast.show({ message: saved ? `«${item.name}» in «Oft gekauft» gemerkt` : `«${item.name}» aus «Oft gekauft» entfernt` })
  }

  const toggleFreq = () => {
    setFreqOpen((o) => {
      localStorage.setItem('freqOpen', o ? '0' : '1')
      return !o
    })
  }

  const freqVisible = showAllFreq ? freqSorted : freqSorted.slice(0, FREQ_LIMIT)

  return (
    <div className="px-4 pb-8">
      {/* Eingabe */}
      <div className="sticky top-0 z-10 -mx-4 bg-bg/95 px-4 pt-3 pb-2 backdrop-blur">
        <form onSubmit={submit} className="flex gap-2">
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="z.B. 2 Milch"
            aria-label="Artikel"
            enterKeyHint="done"
            autoComplete="off"
            autoCorrect="on"
            autoCapitalize="sentences"
            className={`${inputCls} min-w-0 flex-1`}
          />
          <button
            type="submit"
            aria-label="Hinzufügen"
            className="grid size-14 flex-none place-items-center rounded-full bg-accent text-bg shadow-lg shadow-black/40 active:scale-95 active:bg-accent-strong"
          >
            <Plus className="size-7" strokeWidth={2.5} />
          </button>
        </form>
        {suggestions.length > 0 && (
          <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto" aria-label="Vorschläge">
            {suggestions.map((f) => (
              <button
                key={f.key}
                onClick={() => addFrequent(f, true)}
                className="flex min-h-12 flex-none items-center gap-1.5 rounded-full border border-line bg-surface px-4 active:bg-surface-2"
              >
                <Plus className="size-4 text-accent" />
                {f.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Aktive Liste */}
      {items && active.length === 0 && (
        <div className="mt-8 flex flex-col items-center gap-3 text-center text-muted">
          <ShoppingBasket className="size-14 opacity-50" />
          <p className="text-[15px]">
            Die Einkaufsliste ist leer.
            <br />
            Tippe oben einen Artikel ein oder wähle unten aus «Oft gekauft».
            <br />
            Mit dem Stern ☆ merkst du einen Artikel in «Oft gekauft».
          </p>
        </div>
      )}
      {active.length > 0 && (
        <ul className="mt-2 flex flex-col gap-2">
          {active.map((item) => (
            <ItemRow key={item.id} item={item} starred={freqKeys.has(item.key)} onStar={() => toggleStar(item)} onToggle={() => checkOff(item)} onDelete={() => remove(item)} />
          ))}
        </ul>
      )}

      {/* Oft gekauft */}
      {freqSorted.length > 0 && (
        <section className="mt-6">
          <button
            onClick={toggleFreq}
            aria-expanded={freqOpen}
            className="flex min-h-12 w-full items-center justify-between rounded-full px-1 active:bg-white/5"
          >
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Oft gekauft ({freqSorted.length})</h2>
            <ChevronDown className={`size-6 text-muted transition-transform ${freqOpen ? 'rotate-180' : ''}`} />
          </button>
          {freqOpen && (
            <>
              <div className="mt-2 flex flex-wrap gap-2">
                {freqVisible.map((f) => {
                  const onList = activeKeys.has(f.key)
                  return (
                    <div
                      key={f.key}
                      className={`flex min-h-12 items-stretch overflow-hidden rounded-full border ${
                        onList ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line bg-surface'
                      }`}
                    >
                      <button
                        disabled={onList}
                        onClick={() => addFrequent(f)}
                        aria-label={onList ? `${f.name} ist auf der Liste` : `${f.name} hinzufügen`}
                        className="flex items-center gap-1.5 pl-4 pr-1 active:bg-white/10 disabled:cursor-default"
                      >
                        {onList ? <Check className="size-4" strokeWidth={3} /> : <Plus className="size-4 text-accent" />}
                        <span className="max-w-[14rem] truncate">{f.name}</span>
                        <span className="text-xs text-muted">{f.count}×</span>
                      </button>
                      <button
                        aria-label={`${f.name} aus «Oft gekauft» entfernen`}
                        onClick={() => removeFrequent(f)}
                        className="grid w-11 place-items-center text-muted active:bg-white/10"
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                  )
                })}
              </div>
              {freqSorted.length > FREQ_LIMIT && (
                <button onClick={() => setShowAllFreq((s) => !s)} className="mt-2 min-h-12 px-1 font-medium text-accent">
                  {showAllFreq ? 'Weniger anzeigen' : `Alle ${freqSorted.length} anzeigen`}
                </button>
              )}
            </>
          )}
        </section>
      )}

      {/* Erledigt */}
      {done.length > 0 && (
        <Section
          title={`Erledigt (${done.length})`}
          right={
            <button
              onClick={removeDone}
              className="flex min-h-12 items-center gap-2 rounded-full px-4 text-[15px] font-medium text-red-300 active:bg-red-500/10"
            >
              <Trash2 className="size-5" /> Erledigte löschen
            </button>
          }
        >
          <ul className="flex flex-col gap-2">
            {done.map((item) => (
              <ItemRow key={item.id} item={item} starred={freqKeys.has(item.key)} onStar={() => toggleStar(item)} onToggle={() => toggleItem(item)} onDelete={() => remove(item)} />
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

function ItemRow({ item, starred, onStar, onToggle, onDelete }: { item: ShoppingItem; starred: boolean; onStar: () => void; onToggle: () => void; onDelete: () => void }) {
  const [dx, setDx] = useState(0)
  const start = useRef<{ x: number; y: number; id: number; swiping: boolean; w: number } | null>(null)
  const suppressClick = useRef(false)
  const done = item.done === 1

  return (
    <li className="relative overflow-hidden rounded-full">
      <div className={`absolute inset-0 flex items-center bg-red-600/90 px-5 ${dx < 0 ? 'justify-end' : 'justify-start'}`} aria-hidden>
        <Trash2 className="size-6 text-white" />
      </div>
      <div
        className={`relative flex min-h-14 items-stretch border ${done ? 'border-transparent bg-surface/60' : 'border-line bg-surface'} rounded-full`}
        style={{
          transform: `translateX(${dx}px)`,
          transition: start.current?.swiping ? 'none' : 'transform 180ms ease-out',
          touchAction: 'pan-y',
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, swiping: false, w: e.currentTarget.offsetWidth }
        }}
        onPointerMove={(e) => {
          const s = start.current
          if (!s || s.id !== e.pointerId) return
          const ddx = e.clientX - s.x
          const ddy = e.clientY - s.y
          if (!s.swiping) {
            if (Math.abs(ddx) > 12 && Math.abs(ddx) > Math.abs(ddy) * 1.5) {
              s.swiping = true
              e.currentTarget.setPointerCapture(e.pointerId)
            } else if (Math.abs(ddy) > 12) {
              start.current = null
              return
            } else return
          }
          setDx(ddx)
        }}
        onPointerUp={() => {
          const s = start.current
          start.current = null
          if (s?.swiping) {
            suppressClick.current = true
            setTimeout(() => (suppressClick.current = false), 50)
            if (Math.abs(dx) > s.w * 0.35) {
              setDx(dx > 0 ? s.w : -s.w)
              setTimeout(onDelete, 150)
              return
            }
          }
          setDx(0)
        }}
        onPointerCancel={() => {
          start.current = null
          setDx(0)
        }}
      >
        <button
          onClick={() => !suppressClick.current && onToggle()}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-l-full py-3 pl-4 text-left active:bg-white/5"
          aria-label={`${item.name}${item.menge ? `, ${item.menge}` : ''} – ${done ? 'wieder aktiv setzen' : 'abhaken und entfernen'}`}
        >
          {done ? <CircleCheck className="size-7 flex-none text-accent/70" /> : <Circle className="size-7 flex-none text-muted" />}
          <span className={`min-w-0 flex-1 text-[17px] leading-snug break-words ${done ? 'text-muted line-through' : ''}`}>{item.name}</span>
          {item.menge && (
            <span className={`flex-none rounded-full px-2.5 py-0.5 text-sm font-medium ${done ? 'text-muted' : 'bg-surface-2 text-accent'}`}>{item.menge}</span>
          )}
        </button>
        <button
          aria-label={starred ? `${item.name} aus «Oft gekauft» entfernen` : `${item.name} in «Oft gekauft» merken`}
          aria-pressed={starred}
          onClick={() => !suppressClick.current && onStar()}
          className={`grid w-12 flex-none place-items-center active:bg-white/10 ${starred ? 'text-amber-300' : 'text-muted'}`}
        >
          <Star className="size-5" fill={starred ? 'currentColor' : 'none'} />
        </button>
        <button
          aria-label={`${item.name} löschen`}
          onClick={onDelete}
          className="grid w-14 flex-none place-items-center rounded-r-full pr-1 text-muted active:bg-red-500/20 active:text-red-300"
        >
          <X className="size-5" />
        </button>
      </div>
    </li>
  )
}
