const UNITS = [
  'kg', 'g', 'mg', 'l', 'dl', 'cl', 'ml',
  'stk', 'stück', 'st', 'pkg', 'pck', 'pack', 'packung', 'packungen',
  'fl', 'flasche', 'flaschen', 'dose', 'dosen', 'bund', 'becher', 'glas', 'gläser',
  'el', 'tl', 'prise', 'rolle', 'rollen', 'beutel', 'kiste', 'kisten', 'netz', 'schale', 'schalen',
]
const UNIT_RE = `(?:${UNITS.join('|')})\\.?`
const NUM = `\\d+(?:[.,]\\d+)?`

// "2 Milch", "500g Mehl", "500 g Mehl", "2x Milch", "1,5 l Milch"
const LEADING = new RegExp(`^(${NUM})\\s*(x|×|${UNIT_RE})?\\s+(.+)$`, 'iu')
// "Milch 2", "Eier x6", "Eier x 6", "Mehl 500g", "Eier 6x", "Eier 6 Stk"
const TRAILING = new RegExp(`^(.+?)\\s+(?:(?:x|×)\\s*)?(${NUM})\\s*(x|×|${UNIT_RE})?$`, 'iu')

export interface ParsedItem {
  name: string
  menge: string | null
}

function buildMenge(num: string, unit: string | undefined): string {
  if (!unit || /^(x|×)$/i.test(unit)) return num
  return /^[a-zäöü]{1,2}\.?$/i.test(unit) ? `${num}${unit.replace(/\.$/, '')}` : `${num} ${unit}`
}

/** Zerlegt eine Eingabe wie "2 Milch" oder "Eier x6" in Name und Menge. */
export function parseQuantity(input: string): ParsedItem {
  const text = input.replace(/\s+/g, ' ').trim()
  if (!text) return { name: '', menge: null }

  const lead = LEADING.exec(text)
  if (lead) {
    const name = lead[3].trim()
    if (/\p{L}/u.test(name)) return { name, menge: buildMenge(lead[1], lead[2]) }
  }
  const trail = TRAILING.exec(text)
  if (trail) {
    const name = trail[1].trim()
    if (/\p{L}/u.test(name)) return { name, menge: buildMenge(trail[2], trail[3]) }
  }
  return { name: text, menge: null }
}

/** Normalisierter Schlüssel für Vergleiche (Gross-/Kleinschreibung egal). */
export function normalizeKey(name: string): string {
  return name.replace(/\s+/g, ' ').trim().toLocaleLowerCase('de-CH')
}

/**
 * Führt zwei Mengen zusammen. Reine Zahlen oder gleiche Einheiten werden addiert,
 * sonst gewinnt die neue Menge.
 */
export function mergeMenge(a: string | null, b: string | null): string | null {
  if (!a) return b
  if (!b) return a
  const re = /^(\d+(?:[.,]\d+)?)\s*(.*)$/
  const ma = re.exec(a)
  const mb = re.exec(b)
  if (ma && mb && ma[2].toLowerCase() === mb[2].toLowerCase()) {
    const sum = parseFloat(ma[1].replace(',', '.')) + parseFloat(mb[1].replace(',', '.'))
    const num = Number.isInteger(sum) ? String(sum) : String(Math.round(sum * 100) / 100)
    const unit = ma[2]
    if (!unit) return num
    return a.includes(' ') ? `${num} ${unit}` : `${num}${unit}`
  }
  return b
}
