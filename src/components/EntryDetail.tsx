import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock, CalendarDays, Pencil, Trash2 } from 'lucide-react'
import { db, type Photo } from '../lib/db'
import { formatCHF } from '../lib/money'
import { formatDate } from '../lib/dates'
import { Sheet, useConfirm, useToast } from './ui'
import { DaysBadge, END_LABEL, START_LABEL, TypBadge } from './entryMeta'
import { EntryForm } from './EntryForm'
import { PhotoViewer } from './PhotoViewer'
import { useObjectUrl } from './useObjectUrl'

export function EntryDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const entry = useLiveQuery(() => db.entries.get(id), [id])
  const photos = useLiveQuery(async () => {
    const e = await db.entries.get(id)
    if (!e) return []
    return (await db.photos.bulkGet(e.photoIds)).filter((p): p is Photo => !!p)
  }, [id])
  const [editing, setEditing] = useState(false)
  const [viewer, setViewer] = useState<number | null>(null)
  const confirm = useConfirm()
  const toast = useToast()

  async function remove() {
    if (!entry) return
    const ok = await confirm({
      title: 'Eintrag löschen?',
      message: `«${entry.titel}» und ${entry.photoIds.length === 1 ? 'das Foto' : `alle ${entry.photoIds.length} Fotos`} werden endgültig gelöscht.`,
      confirmLabel: 'Löschen',
      danger: true,
    })
    if (!ok) return
    await db.transaction('rw', db.entries, db.photos, async () => {
      await db.photos.where('entryId').equals(entry.id).delete()
      await db.entries.delete(entry.id)
    })
    toast.show({ message: 'Eintrag gelöscht' })
    onClose()
  }

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={entry?.titel ?? ''}
        headerRight={
          entry && (
            <button aria-label="Bearbeiten" className="grid size-14 place-items-center rounded-full active:bg-white/10" onClick={() => setEditing(true)}>
              <Pencil className="size-6" />
            </button>
          )
        }
        footer={
          entry && (
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <button
                onClick={() => setEditing(true)}
                className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-accent font-semibold text-bg active:bg-accent-strong"
              >
                <Pencil className="size-5" /> Bearbeiten
              </button>
              <button
                onClick={remove}
                aria-label="Löschen"
                className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-red-600/15 px-5 font-semibold text-red-300 active:bg-red-600/30"
              >
                <Trash2 className="size-5" /> Löschen
              </button>
            </div>
          )
        }
      >
        {entry === undefined ? null : entry === null ? (
          <p className="p-6 text-muted">Eintrag nicht gefunden.</p>
        ) : (
          <div className="flex flex-col gap-5 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <TypBadge typ={entry.typ} />
              <DaysBadge iso={entry.ablaufDatum} />
            </div>
            <h2 className="text-2xl font-bold break-words">{entry.titel}</h2>
            {entry.betrag != null && <p className="text-3xl font-semibold tabular-nums text-accent">{formatCHF(entry.betrag)}</p>}

            <dl className="grid grid-cols-1 gap-3">
              {entry.startDatum && (
                <div className="flex items-center gap-3 rounded-2xl bg-surface p-4">
                  <CalendarDays className="size-6 text-muted" />
                  <div>
                    <dt className="text-sm text-muted">{START_LABEL[entry.typ]}</dt>
                    <dd className="text-[17px] font-medium">{formatDate(entry.startDatum)}</dd>
                  </div>
                </div>
              )}
              {entry.ablaufDatum && (
                <div className="flex items-center gap-3 rounded-2xl bg-surface p-4">
                  <CalendarClock className="size-6 text-muted" />
                  <div className="flex-1">
                    <dt className="text-sm text-muted">{END_LABEL[entry.typ]}</dt>
                    <dd className="text-[17px] font-medium">{formatDate(entry.ablaufDatum)}</dd>
                  </div>
                  <DaysBadge iso={entry.ablaufDatum} />
                </div>
              )}
            </dl>

            {entry.notizen && (
              <div>
                <h3 className="mb-1.5 text-sm font-medium text-muted">Notizen</h3>
                <p className="rounded-2xl bg-surface p-4 text-[16px] leading-relaxed whitespace-pre-wrap break-words">{entry.notizen}</p>
              </div>
            )}

            {photos && photos.length > 0 && (
              <div>
                <h3 className="mb-1.5 text-sm font-medium text-muted">Fotos ({photos.length})</h3>
                <div className="grid grid-cols-2 gap-2">
                  {photos.map((p, i) => (
                    <Thumb key={p.id} blob={p.blob} onClick={() => setViewer(i)} />
                  ))}
                </div>
              </div>
            )}
            <p className="text-xs text-muted">
              Erfasst {new Date(entry.createdAt).toLocaleString('de-CH')}
              {entry.updatedAt !== entry.createdAt && ` · geändert ${new Date(entry.updatedAt).toLocaleString('de-CH')}`}
            </p>
          </div>
        )}
      </Sheet>
      {editing && entry && <EntryForm entry={entry} onClose={() => setEditing(false)} />}
      {viewer !== null && photos && photos.length > 0 && (
        <PhotoViewer blobs={photos.map((p) => p.blob)} startIndex={viewer} onClose={() => setViewer(null)} />
      )}
    </>
  )
}

function Thumb({ blob, onClick }: { blob: Blob; onClick: () => void }) {
  const url = useObjectUrl(blob)
  return (
    <button onClick={onClick} aria-label="Foto vergrössern" className="aspect-[3/4] overflow-hidden rounded-2xl border border-line bg-surface active:opacity-80">
      {url && <img src={url} alt="" className="size-full object-cover" />}
    </button>
  )
}
