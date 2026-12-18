import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Database, Download, HardDrive, Info, Loader2, RefreshCw, ScanText, Share2, ShieldAlert, Upload } from 'lucide-react'
import { db } from '../lib/db'
import { Sheet, useConfirm, useToast } from './ui'
import { getAutoOcr, setAutoOcr } from '../lib/ocrSettings'

// JSZip wird erst bei Bedarf geladen (kleineres Start-Bundle; offline trotzdem im Precache)
const loadBackup = () => import('../lib/backup')

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(2)} GB`
}

type StorageInfo = { usage?: number; quota?: number; persisted?: boolean }

export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState<string | null>(null)
  const [storage, setStorage] = useState<StorageInfo>({})
  const [counts, setCounts] = useState<{ items: number; entries: number; photos: number } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [autoOcr, setAutoOcrState] = useState(getAutoOcr)

  async function refresh() {
    const s: StorageInfo = {}
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate()
        s.usage = est.usage
        s.quota = est.quota
      }
      if (navigator.storage?.persisted) s.persisted = await navigator.storage.persisted()
    } catch {
      /* nicht unterstützt */
    }
    setStorage(s)
    setCounts({ items: await db.shoppingItems.count(), entries: await db.entries.count(), photos: await db.photos.count() })
  }

  useEffect(() => {
    if (open) void refresh()
  }, [open])

  async function requestPersist() {
    if (!navigator.storage?.persist) {
      toast.show({ message: 'Dieser Browser unterstützt dauerhaften Speicher nicht.', tone: 'error' })
      return
    }
    const ok = await navigator.storage.persist()
    toast.show({
      message: ok
        ? 'Speicher ist jetzt dauerhaft.'
        : 'Der Browser hat abgelehnt. Tipp: App installieren und erneut versuchen.',
      tone: ok ? 'info' : 'error',
    })
    void refresh()
  }

  async function makeZip(): Promise<File> {
    const { serializeBackup, collectBackup, backupFilename } = await loadBackup()
    const bytes = await serializeBackup(await collectBackup(db, __APP_VERSION__))
    return new File([bytes as BlobPart], backupFilename(), { type: 'application/zip' })
  }

  async function exportDownload() {
    setBusy('export')
    try {
      const file = await makeZip()
      const url = URL.createObjectURL(file)
      const a = document.createElement('a')
      a.href = url
      a.download = file.name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      toast.show({ message: `Backup erstellt (${fmtBytes(file.size)})` })
    } catch (e) {
      toast.show({ message: `Export fehlgeschlagen: ${(e as Error).message}`, tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const canShareFiles = typeof navigator.canShare === 'function'

  async function exportShare() {
    setBusy('share')
    try {
      const file = await makeZip()
      if (!navigator.canShare?.({ files: [file] })) {
        toast.show({ message: 'Teilen von Dateien wird hier nicht unterstützt – bitte «Backup herunterladen» verwenden.', tone: 'error' })
        return
      }
      await navigator.share({ files: [file], title: 'Haushalt-Backup' })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.show({ message: `Teilen fehlgeschlagen: ${(e as Error).message}`, tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  async function importFile(file: File | undefined) {
    if (!file) return
    setBusy('import')
    const { deserializeBackup, restoreBackup, BackupError } = await loadBackup()
    try {
      const data = await deserializeBackup(file)
      const t = data.json.tables
      const ok = await confirm({
        title: 'Backup wiederherstellen?',
        message: `Das ersetzt alle aktuellen Daten durch das Backup vom ${new Date(data.json.exportedAt).toLocaleString('de-CH')}: ${t.shoppingItems.length} Einkaufsartikel, ${t.entries.length} Einträge, ${t.photos.length} Fotos. Das kann nicht rückgängig gemacht werden.`,
        confirmLabel: 'Ersetzen',
        danger: true,
      })
      if (!ok) return
      await restoreBackup(db, data)
      toast.show({ message: 'Backup wiederhergestellt.' })
      void refresh()
    } catch (e) {
      toast.show({
        message: e instanceof BackupError ? e.message : `Wiederherstellen fehlgeschlagen: ${(e as Error).message}`,
        tone: 'error',
      })
    } finally {
      setBusy(null)
    }
  }

  async function deleteAll() {
    const a = await confirm({
      title: 'Alle Daten löschen?',
      message: 'Einkaufsliste, «Oft gekauft», alle Quittungen, Garantien, Abos und Fotos werden gelöscht.',
      confirmLabel: 'Weiter',
      danger: true,
    })
    if (!a) return
    const b = await confirm({
      title: 'Wirklich alles löschen?',
      message: 'Letzte Warnung: Ohne Backup sind die Daten unwiderruflich weg.',
      confirmLabel: 'Endgültig löschen',
      danger: true,
    })
    if (!b) return
    const { wipeAll } = await loadBackup()
    await wipeAll(db)
    toast.show({ message: 'Alle Daten gelöscht.' })
    void refresh()
  }

  const buildTime = new Date(__BUILD_TIME__)

  return (
    <Sheet open={open} onClose={onClose} title="Einstellungen">
      <div className="flex flex-col gap-6 p-4 pb-10">
        <Group title="Backup" icon={<Database className="size-5" />}>
          <p className="text-[15px] leading-relaxed text-muted">
            Alle Daten liegen nur auf diesem Gerät. Wer die Browserdaten löscht oder die App deinstalliert, verliert sie. Erstelle regelmässig
            ein ZIP-Backup und speichere es z.B. in Google Drive.
          </p>
          <Btn onClick={exportDownload} busy={busy === 'export'} icon={<Download className="size-5" />}>
            Backup herunterladen (ZIP)
          </Btn>
          <Btn onClick={exportShare} busy={busy === 'share'} disabled={!canShareFiles} icon={<Share2 className="size-5" />}>
            Backup teilen (Drive …)
          </Btn>
          <Btn onClick={() => fileRef.current?.click()} busy={busy === 'import'} icon={<Upload className="size-5" />} variant="secondary">
            Backup wiederherstellen
          </Btn>
          <input
            ref={fileRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            hidden
            onChange={(e) => {
              void importFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </Group>

        <Group title="Texterkennung" icon={<ScanText className="size-5" />}>
          <button
            type="button"
            role="switch"
            aria-checked={autoOcr}
            onClick={() => {
              setAutoOcr(!autoOcr)
              setAutoOcrState(!autoOcr)
            }}
            className="flex min-h-12 items-center justify-between gap-4 text-left text-[15px]"
          >
            <span>Automatische Texterkennung</span>
            <span className={`relative h-7 w-12 flex-none rounded-full transition-colors ${autoOcr ? 'bg-accent' : 'bg-line'}`}>
              <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-[left] ${autoOcr ? 'left-[22px]' : 'left-0.5'}`} />
            </span>
          </button>
          <p className="text-xs leading-relaxed text-muted">
            Liest Händler, Betrag und Datum aus dem Foto und füllt leere Felder aus – direkt auf dem Gerät, nichts wird hochgeladen.
            Beim ersten Mal werden einmalig ca. 6 MB Sprachdaten von dieser App-Adresse geladen, danach funktioniert es offline.
            {!autoOcr && ' Ausgeschaltet: im Formular erscheint stattdessen der Knopf «Text erkennen».'}
          </p>
        </Group>

        <Group title="Speicher" icon={<HardDrive className="size-5" />}>
          <Row label="Belegt">
            {storage.usage != null ? `${fmtBytes(storage.usage)}${storage.quota ? ` von ${fmtBytes(storage.quota)}` : ''}` : 'unbekannt'}
          </Row>
          {counts && (
            <Row label="Inhalt">
              {counts.items} Artikel · {counts.entries} Einträge · {counts.photos} Fotos
            </Row>
          )}
          <Row label="Dauerhaft">
            {storage.persisted == null ? 'unbekannt' : storage.persisted ? <span className="text-accent">Ja</span> : <span className="text-amber-300">Nein</span>}
          </Row>
          {!storage.persisted && (
            <Btn onClick={requestPersist} icon={<ShieldAlert className="size-5" />} variant="secondary">
              Dauerhaften Speicher anfordern
            </Btn>
          )}
        </Group>

        <Group title="App" icon={<Info className="size-5" />}>
          <Row label="Version">{__APP_VERSION__}</Row>
          <Row label="Build">{Number.isNaN(buildTime.getTime()) ? __BUILD_TIME__ : buildTime.toLocaleString('de-CH')}</Row>
          <Row label="Commit">
            <code className="text-sm">{__GIT_SHA__}</code>
          </Row>
          <Btn onClick={() => location.reload()} icon={<RefreshCw className="size-5" />} variant="secondary">
            Neu laden
          </Btn>
          <p className="text-xs text-muted">Updates werden automatisch geladen, sobald eine neue Version verfügbar ist.</p>
        </Group>

        <Group title="Gefahrenzone" icon={<ShieldAlert className="size-5 text-red-300" />}>
          <Btn onClick={deleteAll} variant="danger">
            Alle Daten löschen
          </Btn>
        </Group>
      </div>
    </Sheet>
  )
}

function Group({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-4">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <span className="text-muted">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-8 items-baseline justify-between gap-4 text-[15px]">
      <span className="text-muted">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  )
}

function Btn({
  children,
  onClick,
  icon,
  busy,
  disabled,
  variant = 'primary',
}: {
  children: ReactNode
  onClick: () => void
  icon?: ReactNode
  busy?: boolean
  disabled?: boolean
  variant?: 'primary' | 'secondary' | 'danger'
}) {
  const cls =
    variant === 'primary'
      ? 'bg-accent text-bg active:bg-accent-strong'
      : variant === 'danger'
        ? 'bg-red-600/15 text-red-300 active:bg-red-600/30'
        : 'bg-surface-2 text-white active:bg-line'
  return (
    <button
      onClick={onClick}
      disabled={busy || disabled}
      className={`flex min-h-14 items-center justify-center gap-2 rounded-full px-5 font-semibold disabled:opacity-50 ${cls}`}
    >
      <span className="flex-none">{busy ? <Loader2 className="size-5 animate-spin" /> : icon}</span>
      {children}
    </button>
  )
}
