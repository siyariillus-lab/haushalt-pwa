import Dexie, { type EntityTable } from 'dexie'

export interface ShoppingItem {
  id: string
  name: string
  /** normalisierter Name (lowercase, trim) */
  key: string
  menge: string | null
  /** 0 = offen, 1 = erledigt (Zahl, weil Booleans in IndexedDB nicht indexierbar sind) */
  done: 0 | 1
  createdAt: number
  doneAt: number | null
}

export interface FrequentItem {
  key: string
  name: string
  count: number
  lastUsed: number
}

export type EntryTyp = 'quittung' | 'garantie' | 'abo'

export interface Entry {
  id: string
  titel: string
  typ: EntryTyp
  /** Betrag in CHF (auf 2 Nachkommastellen gerundet) oder null */
  betrag: number | null
  /** ISO-Datum YYYY-MM-DD */
  startDatum: string | null
  /** ISO-Datum YYYY-MM-DD (Ablauf-/Kündigungsdatum) */
  ablaufDatum: string | null
  notizen: string
  createdAt: number
  updatedAt: number
  photoIds: string[]
  /** Roher OCR-Text der Texterkennung (nicht indexiert; wird bei der Suche berücksichtigt) */
  ocrText?: string
}

export interface Photo {
  id: string
  entryId: string
  blob: Blob
  width: number
  height: number
  createdAt: number
}

export const SCHEMA_VERSION = 1

export type HaushaltDB = Dexie & {
  shoppingItems: EntityTable<ShoppingItem, 'id'>
  frequentItems: EntityTable<FrequentItem, 'key'>
  entries: EntityTable<Entry, 'id'>
  photos: EntityTable<Photo, 'id'>
}

export function createDB(name = 'haushalt'): HaushaltDB {
  const d = new Dexie(name) as HaushaltDB
  d.version(SCHEMA_VERSION).stores({
    shoppingItems: 'id, key, done, createdAt, doneAt',
    frequentItems: 'key, count, lastUsed',
    entries: 'id, typ, ablaufDatum, startDatum, createdAt, updatedAt',
    photos: 'id, entryId, createdAt',
  })
  return d
}

export const db = createDB()
