import { useEffect, useRef, useState } from 'react'
import { Camera, ChevronDown, ImagePlus, Loader2, ScanText, Trash2, X } from 'lucide-react'
import { db, type Entry, type EntryTyp } from '../lib/db'
import { betragToInput, parseCHF } from '../lib/money'
import { isValidISODate, todayISO } from '../lib/dates'
import { OCR_DOWNLOAD_MB, getAutoOcr } from '../lib/ocrSettings'
import type { OcrPhase } from '../lib/ocr'

// Texterkennung (tesseract.js + Beleg-Parser) erst bei Bedarf laden
const loadOcr = () => import('../lib/ocr')
import { compressImage } from '../lib/image'
import { uid } from '../lib/id'
import { Field, Sheet, inputCls, useToast } from './ui'
import { END_LABEL, START_LABEL, TYP_ICON, TYP_LABEL } from './entryMeta'
import { useObjectUrl } from './useObjectUrl'

type DraftPhoto = { id: string; blob: Blob; width: number; height: number; isNew: boolean }
type OcrField = 'titel' | 'typ' | 'betrag' | 'startDatum' | 'ablaufDatum'
type OcrState = { phase: OcrPhase; progress: number; firstDownload: boolean }

const PHASE_LABEL: Record<OcrPhase, string> = {
  laden: 'Texterkennung wird gestartet…',
  sprachdaten: 'Sprachdaten werden geladen…',
  erkennen: 'Text wird erkannt…',
}

function ErkanntBadge() {
  return (
    <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-accent uppercase" title="Automatisch aus dem Foto erkannt – bitte prüfen">
      erkannt
    </span>
  )
}

const TYPES: EntryTyp[] = ['quittung', 'garantie', 'abo']

export function EntryForm({ entry, onClose, onSaved }: { entry: Entry | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const toast = useToast()
  const [id] = useState(() => entry?.id ?? uid())
  const [titel, setTitel] = useState(entry?.titel ?? '')
  const [typ, setTyp] = useState<EntryTyp>(entry?.typ ?? 'quittung')
  const [betrag, setBetrag] = useState(betragToInput(entry?.betrag ?? null))
  const [startDatum, setStartDatum] = useState(entry ? (entry.startDatum ?? '') : todayISO())
  const [ablaufDatum, setAblaufDatum] = useState(entry?.ablaufDatum ?? '')
  const [notizen, setNotizen] = useState(entry?.notizen ?? '')
  const [photos, setPhotos] = useState<DraftPhoto[]>([])
  const [busy, setBusy] = useState(0)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<{ titel?: string; betrag?: string }>({})
  const cameraRef = useRef<HTMLInputElement>(null)
  const galleryRef = useRef<HTMLInputElement>(null)

  // ---------- Texterkennung ----------
  const [autoOcr] = useState(getAutoOcr)
  const [ocrText, setOcrText] = useState(entry?.ocrText ?? '')
  const [ocr, setOcr] = useState<OcrState | null>(null)
  const [showText, setShowText] = useState(false)
  const [autoFilled, setAutoFilled] = useState<Set<OcrField>>(() => new Set())
  /** Felder, die der Benutzer selbst angefasst hat – werden nie überschrieben */
  const touched = useRef(new Set<OcrField>())
  /** Originaldatei (volle Auflösung) für «Text erneut erkennen» */
  const ocrSource = useRef<Blob | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const current = useRef({ titel, typ, betrag, startDatum, ablaufDatum })
  current.current = { titel, typ, betrag, startDatum, ablaufDatum }
  const defaultStart = useRef(entry ? null : todayISO())

  useEffect(() => () => abortRef.current?.abort(), [])

  const userEdit = (f: OcrField) => {
    touched.current.add(f)
    setAutoFilled((s) => {
      if (!s.has(f)) return s
      const n = new Set(s)
      n.delete(f)
      return n
    })
  }

  async function runOcr(file: Blob) {
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    ocrSource.current = file
    setOcr({ phase: 'laden', progress: 0, firstDownload: false })
    let isCancel = (_e: unknown) => false
    try {
      const { needsLanguageDownload, recognizeImage, parseReceipt, addMonthsISO, OcrCancelled } = await loadOcr()
      isCancel = (e) => e instanceof OcrCancelled
      if (ac.signal.aborted) return
      const firstDownload = await needsLanguageDownload()
      if (ac.signal.aborted) return
      setOcr({ phase: 'laden', progress: 0, firstDownload })
      const text = await recognizeImage(file, {
        signal: ac.signal,
        onProgress: (p) => !ac.signal.aborted && setOcr({ ...p, firstDownload }),
      })
      if (ac.signal.aborted) return
      const clean = text.replace(/\n{3,}/g, '\n\n').trim()
      setOcrText(clean)
      if (!clean) {
        toast.show({ message: 'Auf dem Foto wurde kein Text erkannt.', tone: 'error' })
        return
      }
      const r = parseReceipt(clean)
      const cur = current.current
      const filled: OcrField[] = []
      const free = (f: OcrField, empty: boolean) => empty && !touched.current.has(f)
      if (r.titel && free('titel', !cur.titel.trim())) {
        setTitel(r.titel)
        filled.push('titel')
      }
      if (r.betrag != null && free('betrag', !cur.betrag.trim())) {
        setBetrag(r.betrag.toFixed(2))
        filled.push('betrag')
      }
      // Typ und Kaufdatum sind bei neuen Einträgen vorbelegt (Quittung / heute) → gelten als leer, solange unberührt
      if (r.typ && r.typ !== cur.typ && free('typ', !entry)) {
        setTyp(r.typ)
        filled.push('typ')
      }
      let start = cur.startDatum
      if (r.kaufDatum && free('startDatum', !cur.startDatum || cur.startDatum === defaultStart.current)) {
        setStartDatum(r.kaufDatum)
        start = r.kaufDatum
        filled.push('startDatum')
      }
      const ablauf = r.ablaufDatum ?? (r.garantieMonate && isValidISODate(start) ? addMonthsISO(start, r.garantieMonate) : undefined)
      if (ablauf && free('ablaufDatum', !cur.ablaufDatum)) {
        setAblaufDatum(ablauf)
        filled.push('ablaufDatum')
      }
      setAutoFilled((s) => new Set([...s, ...filled]))
      toast.show({
        message: filled.length
          ? `${filled.length} ${filled.length === 1 ? 'Feld' : 'Felder'} aus dem Foto ausgefüllt – bitte prüfen.`
          : 'Text erkannt, aber keine leeren Felder zum Ausfüllen gefunden.',
      })
    } catch (e) {
      if (isCancel(e) || ac.signal.aborted) return
      console.warn('OCR fehlgeschlagen', e)
      toast.show({
        message: navigator.onLine
          ? 'Texterkennung fehlgeschlagen. Du kannst die Felder einfach selbst ausfüllen.'
          : 'Texterkennung braucht beim ersten Mal Internet (Sprachdaten). Felder bitte selbst ausfüllen.',
        tone: 'error',
      })
    } finally {
      if (abortRef.current === ac) {
        abortRef.current = null
        setOcr(null)
      }
    }
  }

  function cancelOcr() {
    abortRef.current?.abort()
    abortRef.current = null
    setOcr(null)
    toast.show({ message: 'Texterkennung abgebrochen.' })
  }

  function manualOcr() {
    const src = ocrSource.current ?? photos[0]?.blob
    if (src) void runOcr(src)
  }

  useEffect(() => {
    if (!entry?.photoIds.length) return
    void db.photos.bulkGet(entry.photoIds).then((list) =>
      setPhotos(list.filter((p) => !!p).map((p) => ({ id: p!.id, blob: p!.blob, width: p!.width, height: p!.height, isNew: false }))),
    )
  }, [entry])

  async function onFiles(files: FileList | null) {
    if (!files?.length) return
    const list = Array.from(files)
    // Texterkennung auf dem Original (volle Auflösung) des ersten Fotos
    if (list[0]) {
      ocrSource.current = list[0]
      if (autoOcr) void runOcr(list[0])
    }
    setBusy((b) => b + list.length)
    for (const f of list) {
      try {
        const c = await compressImage(f)
        setPhotos((p) => [...p, { id: uid(), ...c, isNew: true }])
      } catch {
        toast.show({ message: `Foto «${f.name}» konnte nicht gelesen werden.`, tone: 'error' })
      } finally {
        setBusy((b) => b - 1)
      }
    }
  }

  async function save() {
    const errs: typeof errors = {}
    if (!titel.trim()) errs.titel = 'Bitte einen Titel eingeben.'
    const b = parseCHF(betrag)
    if (b !== null && Number.isNaN(b)) errs.betrag = 'Ungültiger Betrag – z.B. 12.50 oder 12,50'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      const now = Date.now()
      const data: Entry = {
        id,
        titel: titel.trim(),
        typ,
        betrag: b,
        startDatum: startDatum || null,
        ablaufDatum: ablaufDatum || null,
        notizen: notizen.trim(),
        createdAt: entry?.createdAt ?? now,
        updatedAt: now,
        photoIds: photos.map((p) => p.id),
        ...(ocrText.trim() ? { ocrText: ocrText.trim() } : {}),
      }
      await db.transaction('rw', db.entries, db.photos, async () => {
        await db.entries.put(data)
        const keep = new Set(data.photoIds)
        const removed = (entry?.photoIds ?? []).filter((pid) => !keep.has(pid))
        if (removed.length) await db.photos.bulkDelete(removed)
        const added = photos.filter((p) => p.isNew)
        if (added.length)
          await db.photos.bulkAdd(
            added.map((p) => ({ id: p.id, entryId: id, blob: p.blob, width: p.width, height: p.height, createdAt: now })),
          )
      })
      toast.show({ message: entry ? 'Änderungen gespeichert' : 'Eintrag gespeichert' })
      onSaved?.(id)
      onClose()
    } catch (e) {
      toast.show({ message: `Speichern fehlgeschlagen: ${(e as Error).message}`, tone: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={entry ? 'Eintrag bearbeiten' : 'Neuer Eintrag'}
      z={50}
      footer={
        <button
          onClick={save}
          disabled={saving || busy > 0}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-accent text-[17px] font-semibold text-bg active:bg-accent-strong disabled:opacity-60"
        >
          {(saving || busy > 0) && <Loader2 className="size-5 animate-spin" />}
          {busy > 0 ? 'Foto wird verarbeitet…' : 'Speichern'}
        </button>
      }
    >
      <div className="flex flex-col gap-5 p-4">
        {ocr && <OcrProgressBar state={ocr} onCancel={cancelOcr} />}

        <Field label="Titel *" badge={autoFilled.has('titel') && <ErkanntBadge />}>
          <input
            value={titel}
            onChange={(e) => {
              setTitel(e.target.value)
              userEdit('titel')
            }}
            placeholder="z.B. Waschmaschine, Netflix, Velo"
            autoCapitalize="sentences"
            className={`${inputCls} ${autoFilled.has('titel') ? ring : ''}`}
            aria-invalid={!!errors.titel}
          />
          {errors.titel && <span className="mt-1 block text-sm text-red-300">{errors.titel}</span>}
        </Field>

        <div>
          <span className="mb-1.5 flex items-center gap-2 text-sm font-medium text-muted">
            Typ {autoFilled.has('typ') && <ErkanntBadge />}
          </span>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Typ">
            {TYPES.map((t) => {
              const Icon = TYP_ICON[t]
              const sel = typ === t
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={sel}
                  onClick={() => {
                    setTyp(t)
                    userEdit('typ')
                  }}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-3xl border text-sm font-semibold ${
                    sel ? 'border-accent bg-accent/15 text-accent' : 'border-line bg-surface text-muted active:bg-surface-2'
                  }`}
                >
                  <Icon className="size-6" />
                  {TYP_LABEL[t]}
                </button>
              )
            })}
          </div>
        </div>

        <Field label="Betrag (CHF)" badge={autoFilled.has('betrag') && <ErkanntBadge />}>
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted">CHF</span>
            <input
              value={betrag}
              onChange={(e) => {
                setBetrag(e.target.value)
                userEdit('betrag')
              }}
              onBlur={() => {
                const v = parseCHF(betrag)
                if (v !== null && !Number.isNaN(v)) setBetrag(v.toFixed(2))
              }}
              inputMode="decimal"
              placeholder="0.00"
              className={`${inputCls} pl-16 ${autoFilled.has('betrag') ? ring : ''}`}
              aria-invalid={!!errors.betrag}
            />
          </div>
          {errors.betrag && <span className="mt-1 block text-sm text-red-300">{errors.betrag}</span>}
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={START_LABEL[typ]} badge={autoFilled.has('startDatum') && <ErkanntBadge />}>
            <input
              type="date"
              value={startDatum}
              onChange={(e) => {
                setStartDatum(e.target.value)
                userEdit('startDatum')
              }}
              className={`${inputCls} px-3 ${autoFilled.has('startDatum') ? ring : ''}`}
            />
          </Field>
          <Field label={`${END_LABEL[typ]} (optional)`} badge={autoFilled.has('ablaufDatum') && <ErkanntBadge />}>
            <input
              type="date"
              value={ablaufDatum}
              onChange={(e) => {
                setAblaufDatum(e.target.value)
                userEdit('ablaufDatum')
              }}
              className={`${inputCls} px-3 ${autoFilled.has('ablaufDatum') ? ring : ''}`}
            />
          </Field>
        </div>
        {ablaufDatum && (
          <button
            type="button"
            onClick={() => {
              setAblaufDatum('')
              userEdit('ablaufDatum')
            }}
            className="-mt-3 self-end min-h-11 px-2 text-sm text-muted underline">
            Ablaufdatum entfernen
          </button>
        )}

        <Field label="Notizen">
          <textarea
            value={notizen}
            onChange={(e) => setNotizen(e.target.value)}
            rows={3}
            placeholder="Laden, Seriennummer, Kundennummer…"
            className={`${inputCls} !rounded-3xl py-3`}
          />
        </Field>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-muted">Fotos</span>
          {photos.length > 0 && (
            <div className="mb-3 grid grid-cols-3 gap-2">
              {photos.map((p) => (
                <DraftThumb key={p.id} blob={p.blob} onRemove={() => setPhotos((list) => list.filter((x) => x.id !== p.id))} />
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="flex min-h-14 items-center justify-center gap-2 rounded-full border border-line bg-surface font-medium active:bg-surface-2"
            >
              <Camera className="size-6 text-accent" /> Kamera
            </button>
            <button
              type="button"
              onClick={() => galleryRef.current?.click()}
              className="flex min-h-14 items-center justify-center gap-2 rounded-full border border-line bg-surface font-medium active:bg-surface-2"
            >
              <ImagePlus className="size-6 text-accent" /> Galerie
            </button>
          </div>
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              void onFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <input
            ref={galleryRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              void onFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <p className="mt-2 text-xs text-muted">Fotos werden verkleinert (max. 1200 px breit) und nur auf diesem Gerät gespeichert.</p>

          {(photos.length > 0 || ocrSource.current) && !ocr && (
            <button
              type="button"
              onClick={manualOcr}
              className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface font-medium active:bg-surface-2"
            >
              <ScanText className="size-5 text-accent" />
              {ocrText || (autoOcr && ocrSource.current) ? 'Text erneut erkennen' : 'Text erkennen'}
            </button>
          )}

          {ocrText && (
            <div className="mt-3 rounded-2xl border border-line bg-surface">
              <button
                type="button"
                onClick={() => setShowText((v) => !v)}
                aria-expanded={showText}
                className="flex min-h-12 w-full items-center justify-between px-4 text-sm font-medium text-muted"
              >
                Erkannter Text
                <ChevronDown className={`size-5 transition-transform ${showText ? 'rotate-180' : ''}`} />
              </button>
              {showText && (
                <pre
                  data-testid="ocr-text"
                  className="max-h-64 overflow-auto border-t border-line px-4 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-white/90 select-text"
                >
                  {ocrText}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  )
}

const ring = 'border-accent/70 ring-2 ring-accent/25'

function OcrProgressBar({ state, onCancel }: { state: OcrState; onCancel: () => void }) {
  const label =
    state.firstDownload && state.phase !== 'erkennen'
      ? `Sprachdaten werden geladen (einmalig ~${OCR_DOWNLOAD_MB} MB)…`
      : PHASE_LABEL[state.phase]
  const pct = state.phase === 'erkennen' ? Math.round(state.progress * 100) : null
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={pct ?? undefined} aria-valuemin={0} aria-valuemax={100} className="rounded-2xl border border-accent/40 bg-accent/10 p-3">
      <div className="flex items-center gap-3">
        <Loader2 className="size-5 flex-none animate-spin text-accent" />
        <span className="flex-1 text-sm font-medium">
          {label}
          {pct != null && <span className="ml-1 text-muted">{pct} %</span>}
        </span>
        <button type="button" onClick={onCancel} className="flex min-h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-muted active:bg-surface-2">
          <X className="size-4" /> Abbrechen
        </button>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full bg-accent transition-[width] duration-300 ${pct == null ? 'w-1/3 animate-pulse' : ''}`}
          style={pct != null ? { width: `${Math.max(3, pct)}%` } : undefined}
        />
      </div>
    </div>
  )
}

function DraftThumb({ blob, onRemove }: { blob: Blob; onRemove: () => void }) {
  const url = useObjectUrl(blob)
  return (
    <div className="relative aspect-square overflow-hidden rounded-xl border border-line bg-surface">
      {url && <img src={url} alt="" className="size-full object-cover" />}
      <button
        type="button"
        aria-label="Foto entfernen"
        onClick={onRemove}
        className="absolute top-0 right-0 grid size-12 place-items-center"
      >
        <span className="grid size-9 place-items-center rounded-full bg-black/75 text-red-300 ring-1 ring-white/20">
          <Trash2 className="size-5" />
        </span>
      </button>
    </div>
  )
}
