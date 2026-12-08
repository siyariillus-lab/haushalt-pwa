import JSZip from 'jszip'
import { SCHEMA_VERSION, type Entry, type FrequentItem, type HaushaltDB, type Photo, type ShoppingItem } from './db'

export const BACKUP_APP = 'haushalt'

export interface PhotoMeta {
  id: string
  entryId: string
  width: number
  height: number
  createdAt: number
  type: string
  file: string
}

export interface BackupJson {
  app: typeof BACKUP_APP
  schemaVersion: number
  exportedAt: string
  appVersion?: string
  tables: {
    shoppingItems: ShoppingItem[]
    frequentItems: FrequentItem[]
    entries: Entry[]
    photos: PhotoMeta[]
  }
}

export interface BackupData {
  json: BackupJson
  photos: Photo[]
}

function ext(type: string) {
  if (type === 'image/png') return 'png'
  if (type === 'image/webp') return 'webp'
  return 'jpg'
}

export async function collectBackup(d: HaushaltDB, appVersion?: string): Promise<BackupData> {
  return d.transaction('r', d.shoppingItems, d.frequentItems, d.entries, d.photos, async () => {
    const [shoppingItems, frequentItems, entries, photos] = await Promise.all([
      d.shoppingItems.toArray(),
      d.frequentItems.toArray(),
      d.entries.toArray(),
      d.photos.toArray(),
    ])
    const json: BackupJson = {
      app: BACKUP_APP,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      appVersion,
      tables: {
        shoppingItems,
        frequentItems,
        entries,
        photos: photos.map((p) => ({
          id: p.id,
          entryId: p.entryId,
          width: p.width,
          height: p.height,
          createdAt: p.createdAt,
          type: p.blob.type || 'image/jpeg',
          file: `images/${p.id}.${ext(p.blob.type)}`,
        })),
      },
    }
    return { json, photos }
  })
}

/** Erstellt das ZIP (data.json + images/<id>.jpg). */
export async function serializeBackup(data: BackupData): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file('data.json', JSON.stringify(data.json, null, 2))
  const metaById = new Map(data.json.tables.photos.map((m) => [m.id, m]))
  for (const p of data.photos) {
    const meta = metaById.get(p.id)!
    zip.file(meta.file, new Uint8Array(await p.blob.arrayBuffer()), { compression: 'STORE' })
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } })
}

export class BackupError extends Error {}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Liest und validiert ein Backup-ZIP. */
export async function deserializeBackup(input: Blob | ArrayBuffer | Uint8Array): Promise<BackupData> {
  let zip: JSZip
  try {
    const buf = input instanceof Blob ? await input.arrayBuffer() : input
    zip = await JSZip.loadAsync(buf)
  } catch {
    throw new BackupError('Die Datei ist kein gültiges ZIP-Archiv.')
  }
  const dataFile = zip.file('data.json')
  if (!dataFile) throw new BackupError('data.json fehlt im Backup.')
  let json: unknown
  try {
    json = JSON.parse(await dataFile.async('string'))
  } catch {
    throw new BackupError('data.json ist beschädigt.')
  }
  if (!isObj(json) || json.app !== BACKUP_APP) throw new BackupError('Das ist kein Haushalt-Backup.')
  if (typeof json.schemaVersion !== 'number' || json.schemaVersion > SCHEMA_VERSION)
    throw new BackupError('Das Backup stammt aus einer neueren App-Version. Bitte App aktualisieren.')
  const t = json.tables
  if (!isObj(t)) throw new BackupError('Tabellen fehlen im Backup.')
  for (const name of ['shoppingItems', 'frequentItems', 'entries', 'photos']) {
    if (!Array.isArray(t[name])) throw new BackupError(`Tabelle "${name}" fehlt oder ist ungültig.`)
  }
  const tables = t as unknown as BackupJson['tables']
  for (const s of tables.shoppingItems) if (!isObj(s) || typeof s.id !== 'string' || typeof s.name !== 'string') throw new BackupError('Ungültiger Einkaufsartikel im Backup.')
  for (const f of tables.frequentItems) if (!isObj(f) || typeof f.key !== 'string') throw new BackupError('Ungültiger "Oft gekauft"-Eintrag im Backup.')
  for (const e of tables.entries) if (!isObj(e) || typeof e.id !== 'string' || typeof e.titel !== 'string') throw new BackupError('Ungültiger Eintrag im Backup.')

  const photos: Photo[] = []
  for (const m of tables.photos) {
    if (!isObj(m) || typeof m.id !== 'string' || typeof m.file !== 'string') throw new BackupError('Ungültige Foto-Metadaten im Backup.')
    const f = zip.file(m.file)
    if (!f) throw new BackupError(`Bild ${m.file} fehlt im Backup.`)
    const bytes = await f.async('uint8array')
    photos.push({
      id: m.id,
      entryId: m.entryId,
      width: m.width,
      height: m.height,
      createdAt: m.createdAt,
      blob: new Blob([bytes as BlobPart], { type: m.type || 'image/jpeg' }),
    })
  }
  // Normalisieren (ältere/fehlende Felder)
  for (const e of tables.entries) {
    e.photoIds = Array.isArray(e.photoIds) ? e.photoIds : []
    e.notizen ??= ''
    // ocrText ist optional (ältere Backups haben ihn nicht)
    if (e.ocrText != null && typeof e.ocrText !== 'string') delete e.ocrText
  }
  return { json: json as unknown as BackupJson, photos }
}

/** Ersetzt ALLE Daten durch das Backup – in einer einzigen Transaktion. */
export async function restoreBackup(d: HaushaltDB, data: BackupData): Promise<void> {
  const t = data.json.tables
  await d.transaction('rw', d.shoppingItems, d.frequentItems, d.entries, d.photos, async () => {
    await Promise.all([d.shoppingItems.clear(), d.frequentItems.clear(), d.entries.clear(), d.photos.clear()])
    await d.shoppingItems.bulkAdd(t.shoppingItems)
    await d.frequentItems.bulkAdd(t.frequentItems)
    await d.entries.bulkAdd(t.entries)
    await d.photos.bulkAdd(data.photos)
  })
}

export async function wipeAll(d: HaushaltDB): Promise<void> {
  await d.transaction('rw', d.shoppingItems, d.frequentItems, d.entries, d.photos, async () => {
    await Promise.all([d.shoppingItems.clear(), d.frequentItems.clear(), d.entries.clear(), d.photos.clear()])
  })
}

export function backupFilename(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `haushalt-backup-${y}-${m}-${d}.zip`
}
