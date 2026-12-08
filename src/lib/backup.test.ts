import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { createDB, type HaushaltDB } from './db'
import { BackupError, backupFilename, collectBackup, deserializeBackup, restoreBackup, serializeBackup } from './backup'
import { addShoppingItem, toggleFrequent } from './shopping'

let n = 0
const dbs: HaushaltDB[] = []
function freshDB() {
  const d = createDB(`test-${n++}`)
  dbs.push(d)
  return d
}
afterEach(async () => {
  for (const d of dbs.splice(0)) await d.delete()
})

async function seed(d: HaushaltDB) {
  await addShoppingItem('2 Milch', d)
  await addShoppingItem('Brot', d)
  await d.entries.add({
    id: 'e1', titel: 'Waschmaschine', typ: 'garantie', betrag: 899.9, startDatum: '2025-03-01', ablaufDatum: '2027-03-01',
    notizen: 'Fust', createdAt: 1, updatedAt: 2, photoIds: ['p1'],
  })
  await d.photos.add({
    id: 'p1', entryId: 'e1', width: 2, height: 1, createdAt: 3,
    blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x11, 0x22])], { type: 'image/jpeg' }),
  })
}

describe('Backup', () => {
  it('Roundtrip export → import ergibt identische Daten', async () => {
    const src = freshDB()
    await seed(src)
    const zipBytes = await serializeBackup(await collectBackup(src, '1.0.0'))

    const zip = await JSZip.loadAsync(zipBytes)
    expect(zip.file('data.json')).toBeTruthy()
    expect(zip.file('images/p1.jpg')).toBeTruthy()

    const dst = freshDB()
    await addShoppingItem('Wird überschrieben', dst)
    const data = await deserializeBackup(zipBytes)
    await restoreBackup(dst, data)

    expect(await dst.shoppingItems.orderBy('createdAt').toArray()).toEqual(await src.shoppingItems.orderBy('createdAt').toArray())
    expect(await dst.frequentItems.toArray()).toEqual(await src.frequentItems.toArray())
    expect(await dst.entries.toArray()).toEqual(await src.entries.toArray())
    const p = (await dst.photos.get('p1'))!
    expect(p.width).toBe(2)
    expect(p.blob.type).toBe('image/jpeg')
    expect(Array.from(new Uint8Array(await p.blob.arrayBuffer()))).toEqual([0xff, 0xd8, 0xff, 0x00, 0x11, 0x22])
    expect(await dst.shoppingItems.where('key').equals('wird überschrieben').count()).toBe(0)
  })

  it('OCR-Text wird mitgesichert; alte Backups ohne ocrText bleiben gültig', async () => {
    const src = freshDB()
    await seed(src)
    await src.entries.add({
      id: 'e2', titel: 'Migros', typ: 'quittung', betrag: 9.41, startDatum: '2026-12-04', ablaufDatum: null,
      notizen: '', createdAt: 5, updatedAt: 5, photoIds: [], ocrText: 'MIGROS\nTOTAL CHF 9.41',
    })
    const bytes = await serializeBackup(await collectBackup(src))
    const dst = freshDB()
    await restoreBackup(dst, await deserializeBackup(bytes))
    expect((await dst.entries.get('e2'))!.ocrText).toBe('MIGROS\nTOTAL CHF 9.41')
    expect((await dst.entries.get('e1'))!.ocrText).toBeUndefined()

    // Backup im alten Format (Einträge ohne ocrText-Feld)
    const zip = await JSZip.loadAsync(bytes)
    const json = JSON.parse(await zip.file('data.json')!.async('string'))
    for (const e of json.tables.entries) delete e.ocrText
    zip.file('data.json', JSON.stringify(json))
    const old = await deserializeBackup(await zip.generateAsync({ type: 'uint8array' }))
    expect(old.json.tables.entries.every((e) => e.ocrText === undefined)).toBe(true)
    const dst2 = freshDB()
    await restoreBackup(dst2, old)
    expect(await dst2.entries.count()).toBe(2)
  })

  it('lehnt Nicht-ZIP ab', async () => {
    await expect(deserializeBackup(new Uint8Array([1, 2, 3]))).rejects.toBeInstanceOf(BackupError)
  })

  it('lehnt fremdes JSON ab', async () => {
    const zip = new JSZip()
    zip.file('data.json', JSON.stringify({ app: 'anders' }))
    await expect(deserializeBackup(await zip.generateAsync({ type: 'uint8array' }))).rejects.toThrow('kein Haushalt-Backup')
  })

  it('lehnt fehlende Bilder ab', async () => {
    const src = freshDB()
    await seed(src)
    const zip = await JSZip.loadAsync(await serializeBackup(await collectBackup(src)))
    zip.remove('images/p1.jpg')
    await expect(deserializeBackup(await zip.generateAsync({ type: 'uint8array' }))).rejects.toThrow('fehlt')
  })

  it('Dateiname', () => {
    expect(backupFilename(new Date(2026, 11, 6))).toBe('haushalt-backup-2026-12-06.zip')
  })
})

describe('Einkaufsliste', () => {
  it('Hinzufügen merkt nichts automatisch in Oft gekauft', async () => {
    const d = freshDB()
    await addShoppingItem('2 Milch', d)
    expect(await d.frequentItems.count()).toBe(0)
  })
  it('manuell gemerkt: an/aus und Zählung', async () => {
    const d = freshDB()
    expect(await toggleFrequent('Brot', d)).toBe(true)
    await addShoppingItem('brot', d)
    expect(await d.frequentItems.get('brot')).toMatchObject({ count: 2, name: 'brot' })
    expect(await toggleFrequent('Brot', d)).toBe(false)
    expect(await d.frequentItems.count()).toBe(0)
  })
  it('Duplikate werden zusammengeführt, Oft gekauft gezählt', async () => {
    const d = freshDB()
    await toggleFrequent('Milch', d)
    expect((await addShoppingItem('2 Milch', d)).status).toBe('added')
    expect((await addShoppingItem('milch 3', d)).status).toBe('merged')
    const items = await d.shoppingItems.toArray()
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ name: 'Milch', menge: '5' })
    const f = await d.frequentItems.get('milch')
    expect(f).toMatchObject({ count: 3, name: 'milch' })
  })
  it('erledigter Artikel wird wieder geöffnet statt dupliziert', async () => {
    const d = freshDB()
    await addShoppingItem('Brot', d)
    const [it0] = await d.shoppingItems.toArray()
    await d.shoppingItems.update(it0.id, { done: 1, doneAt: 1 })
    expect((await addShoppingItem('Brot', d)).status).toBe('reopened')
    const items = await d.shoppingItems.toArray()
    expect(items).toHaveLength(1)
    expect(items[0].done).toBe(0)
  })
})
