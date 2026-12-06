import { db as defaultDb, type HaushaltDB, type ShoppingItem } from './db'
import { mergeMenge, normalizeKey, parseQuantity } from './quantity'
import { uid } from './id'

export type AddResult = { status: 'added' | 'merged' | 'reopened' | 'empty'; name: string }

/** Zählt nur Artikel, die bereits manuell in «Oft gekauft» gemerkt wurden. */
async function recordFrequent(d: HaushaltDB, key: string, name: string, now: number) {
  const f = await d.frequentItems.get(key)
  if (f) await d.frequentItems.update(key, { name, count: f.count + 1, lastUsed: now })
}

/** Merkt einen Artikel manuell in «Oft gekauft» bzw. entfernt ihn wieder. Gibt true zurück, wenn er jetzt gemerkt ist. */
export async function toggleFrequent(name: string, d: HaushaltDB = defaultDb): Promise<boolean> {
  name = name.replace(/\s+/g, ' ').trim()
  const key = normalizeKey(name)
  if (!key) return false
  return d.transaction('rw', d.frequentItems, async () => {
    if (await d.frequentItems.get(key)) {
      await d.frequentItems.delete(key)
      return false
    }
    await d.frequentItems.add({ key, name, count: 1, lastUsed: Date.now() })
    return true
  })
}

/** Fügt einen Artikel hinzu (Eingabe wird nach Menge geparst). Duplikate werden zusammengeführt. */
export async function addShoppingItem(input: string, d: HaushaltDB = defaultDb): Promise<AddResult> {
  const { name, menge } = parseQuantity(input)
  return addParsed(name, menge, d)
}

export async function addParsed(name: string, menge: string | null, d: HaushaltDB = defaultDb): Promise<AddResult> {
  name = name.replace(/\s+/g, ' ').trim()
  if (!name) return { status: 'empty', name }
  const key = normalizeKey(name)
  const now = Date.now()
  return d.transaction('rw', d.shoppingItems, d.frequentItems, async () => {
    await recordFrequent(d, key, name, now)
    const existing = await d.shoppingItems.where('key').equals(key).toArray()
    const open = existing.find((i) => i.done === 0)
    if (open) {
      await d.shoppingItems.update(open.id, { menge: mergeMenge(open.menge, menge) })
      return { status: 'merged', name: open.name } as AddResult
    }
    const done = existing.sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))[0]
    if (done) {
      await d.shoppingItems.update(done.id, { name, menge, done: 0, doneAt: null, createdAt: now })
      // weitere erledigte Duplikate aufräumen
      const rest = existing.filter((i) => i.id !== done.id).map((i) => i.id)
      if (rest.length) await d.shoppingItems.bulkDelete(rest)
      return { status: 'reopened', name } as AddResult
    }
    await d.shoppingItems.add({ id: uid(), name, key, menge, done: 0, createdAt: now, doneAt: null })
    return { status: 'added', name } as AddResult
  })
}

export async function toggleItem(item: ShoppingItem, d: HaushaltDB = defaultDb) {
  if (item.done) {
    // Zurück auf die aktive Liste – falls bereits ein offenes Duplikat existiert, zusammenführen
    await d.transaction('rw', d.shoppingItems, async () => {
      const open = await d.shoppingItems.where('key').equals(item.key).filter((i) => i.done === 0).first()
      if (open) {
        await d.shoppingItems.update(open.id, { menge: mergeMenge(open.menge, item.menge) })
        await d.shoppingItems.delete(item.id)
      } else {
        await d.shoppingItems.update(item.id, { done: 0, doneAt: null })
      }
    })
  } else {
    await d.shoppingItems.update(item.id, { done: 1, doneAt: Date.now() })
  }
}

export async function deleteItem(id: string, d: HaushaltDB = defaultDb): Promise<ShoppingItem | undefined> {
  const item = await d.shoppingItems.get(id)
  await d.shoppingItems.delete(id)
  return item
}

export async function clearDone(d: HaushaltDB = defaultDb): Promise<ShoppingItem[]> {
  return d.transaction('rw', d.shoppingItems, async () => {
    const done = await d.shoppingItems.where('done').equals(1).toArray()
    await d.shoppingItems.bulkDelete(done.map((i) => i.id))
    return done
  })
}

export async function restoreItems(items: ShoppingItem[], d: HaushaltDB = defaultDb) {
  await d.shoppingItems.bulkPut(items)
}
