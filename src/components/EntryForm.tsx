import { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { db, type Entry, type EntryTyp } from '../lib/db'
import { betragToInput, parseCHF } from '../lib/money'
import { todayISO } from '../lib/dates'
import { compressImage } from '../lib/image'
import { uid } from '../lib/id'
import { Field, Sheet, inputCls, useToast } from './ui'
import { END_LABEL, START_LABEL, TYP_ICON, TYP_LABEL } from './entryMeta'
import { useObjectUrl } from './useObjectUrl'

type DraftPhoto = { id: string; blob: Blob; width: number; height: number; isNew: boolean }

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

  useEffect(() => {
    if (!entry?.photoIds.length) return
    void db.photos.bulkGet(entry.photoIds).then((list) =>
      setPhotos(list.filter((p) => !!p).map((p) => ({ id: p!.id, blob: p!.blob, width: p!.width, height: p!.height, isNew: false }))),
    )
  }, [entry])

  async function onFiles(files: FileList | null) {
    if (!files?.length) return
    const list = Array.from(files)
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
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-[17px] font-semibold text-bg active:bg-accent-strong disabled:opacity-60"
        >
          {(saving || busy > 0) && <Loader2 className="size-5 animate-spin" />}
          {busy > 0 ? 'Foto wird verarbeitet…' : 'Speichern'}
        </button>
      }
    >
      <div className="flex flex-col gap-5 p-4">
        <Field label="Titel *">
          <input
            value={titel}
            onChange={(e) => setTitel(e.target.value)}
            placeholder="z.B. Waschmaschine, Netflix, Velo"
            autoCapitalize="sentences"
            className={inputCls}
            aria-invalid={!!errors.titel}
          />
          {errors.titel && <span className="mt-1 block text-sm text-red-300">{errors.titel}</span>}
        </Field>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-muted">Typ</span>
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
                  onClick={() => setTyp(t)}
                  className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border text-sm font-semibold ${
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

        <Field label="Betrag (CHF)">
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted">CHF</span>
            <input
              value={betrag}
              onChange={(e) => setBetrag(e.target.value)}
              onBlur={() => {
                const v = parseCHF(betrag)
                if (v !== null && !Number.isNaN(v)) setBetrag(v.toFixed(2))
              }}
              inputMode="decimal"
              placeholder="0.00"
              className={`${inputCls} pl-16`}
              aria-invalid={!!errors.betrag}
            />
          </div>
          {errors.betrag && <span className="mt-1 block text-sm text-red-300">{errors.betrag}</span>}
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={START_LABEL[typ]}>
            <input type="date" value={startDatum} onChange={(e) => setStartDatum(e.target.value)} className={`${inputCls} px-3`} />
          </Field>
          <Field label={`${END_LABEL[typ]} (optional)`}>
            <input type="date" value={ablaufDatum} onChange={(e) => setAblaufDatum(e.target.value)} className={`${inputCls} px-3`} />
          </Field>
        </div>
        {ablaufDatum && (
          <button type="button" onClick={() => setAblaufDatum('')} className="-mt-3 self-end min-h-11 px-2 text-sm text-muted underline">
            Ablaufdatum entfernen
          </button>
        )}

        <Field label="Notizen">
          <textarea
            value={notizen}
            onChange={(e) => setNotizen(e.target.value)}
            rows={3}
            placeholder="Laden, Seriennummer, Kundennummer…"
            className={`${inputCls} py-3`}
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
              className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-line bg-surface font-medium active:bg-surface-2"
            >
              <Camera className="size-6 text-accent" /> Kamera
            </button>
            <button
              type="button"
              onClick={() => galleryRef.current?.click()}
              className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-line bg-surface font-medium active:bg-surface-2"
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
        </div>
      </div>
    </Sheet>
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
