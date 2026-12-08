import type { EntryTyp } from './db'
import { isValidISODate, todayISO } from './dates'

/**
 * Liest aus OCR-Text (Quittung, Rechnung, Vertrag) die Felder für das Eintragsformular.
 * Reine Funktion ohne DOM – wird in receipt.test.ts ausführlich getestet.
 */
export interface ParsedReceipt {
  titel?: string
  betrag?: number
  /** ISO YYYY-MM-DD */
  kaufDatum?: string
  /** ISO YYYY-MM-DD */
  ablaufDatum?: string
  typ?: EntryTyp
  notizen?: string
  /** Garantiedauer in Monaten, falls erkannt (Formular kann damit selbst rechnen) */
  garantieMonate?: number
  /** Wie sicher die einzelnen Felder sind */
  confidence: {
    titel?: 'bekannt' | 'erste-zeile'
    betrag?: 'total' | 'zahlung' | 'groesster'
    kaufDatum?: 'datum-wort' | 'erstes'
    ablaufDatum?: 'explizit' | 'garantiedauer'
    typ?: 'stichwort' | 'standard'
  }
}

// ---------- Hilfen ----------

/** Typische OCR-Verwechslungen in Zahlen korrigieren (O→0, l/I→1, S→5 nur zwischen Ziffern). */
function fixDigits(line: string): string {
  let s = line
  for (let i = 0; i < 2; i++) {
    s = s
      .replace(/(\d[.,'’:/]?)[oO](?=[\d.,'’\-/\s]|$)/g, '$10')
      .replace(/(^|[\s(])[oO](?=[.,]\d)/g, '$10')
      .replace(/(\d)[lI|](?=[\d.,])/g, '$11')
      .replace(/(\d[.,])[lI|](?=\d)/g, '$11')
      .replace(/(\d)[S](?=\d)/g, '$15')
  }
  // "12 . 50" / "12 ,50" → "12.50"
  s = s.replace(/(\d) ?([.,]) (?=\d{2}\b)/g, '$1$2').replace(/(\d) (?=[.,]\d{2}\b)/g, '$1')
  return s
}

function norm(s: string): string {
  return s.toLocaleLowerCase('de-CH').normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function splitLines(text: string): string[] {
  return text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/[\t ]+/g, ' ').trim())
    .filter((l) => l.length > 0)
}

const pad = (n: number) => String(n).padStart(2, '0')

export function addMonthsISO(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const total = (m - 1) + months
  const ny = y + Math.floor(total / 12)
  const nm = ((total % 12) + 12) % 12
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, last))}`
}

function toISO(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000
  const iso = `${y}-${pad(m)}-${pad(d)}`
  return isValidISODate(iso) ? iso : null
}

// ---------- Beträge ----------

interface Amount {
  value: number
  negative: boolean
}

// 1'234.50 · 1’234.50 · 1 234.50 · 1.234,50 · 12,50 · 12.50 · 12.- · 12.50-
const AMOUNT_RE =
  /(?<![\d.,'’/:])(-\s?)?(\d{1,3}(?:['’`´ ]\d{3})+|\d{1,3}(?:\.\d{3})+(?=,\d{2})|\d{1,3}(?:,\d{3})+(?=\.\d{2})|\d+)(?:([.,])(\d{2})|[.,](-{1,2}|—|–))(?![\d%]|[.,]\d)(\s?-(?!\d))?/g

/** Alle Beträge einer Zeile (nur mit 2 Nachkommastellen oder ".-", ausser direkt nach CHF/Fr.). */
export function findAmounts(line: string): Amount[] {
  const s = fixDigits(line)
  const out: Amount[] = []
  for (const m of s.matchAll(AMOUNT_RE)) {
    const intPart = m[2].replace(/['’`´ .,]/g, '')
    const dec = m[4] ?? '00'
    const value = Math.round(parseFloat(`${intPart}.${dec}`) * 100) / 100
    if (!Number.isFinite(value)) continue
    out.push({ value, negative: !!m[1] || !!m[6] })
  }
  // "CHF 120" / "Fr. 45" ohne Nachkommastellen
  if (!out.length) {
    const m = /\b(?:chf|sfr\.?|fr\.)\s*(\d{1,3}(?:['’ ]\d{3})+|\d{1,6})(?![\d.,])/i.exec(s)
    if (m) out.push({ value: Number(m[1].replace(/['’ ]/g, '')), negative: false })
  }
  return out
}

const IGNORE_AMOUNT =
  /\b(mwst|mw\.?st|mehrwertsteuer|vat|tva|iva|ust|steuer|netto|exkl|r[uü]ckgeld|rueckgeld|retour|gegeben|erhalten|wechselgeld|rendu|change|rabatt|aktion|ersparnis|gespart|sie sparen|reduktion|cumulus|supercard|punkte|bonus|trinkgeld|tip|saldo|guthaben|depot|pfand|einzelpreis|st[uü]ckpreis|preis\/kg|kg)\b|\d\s?%|%/
const INCL_VAT = /\b(inkl|incl|inklusive|ttc)\b/
const TOTAL_WORDS =
  /\b(total|totale|summe|gesamt\w*|gesamtbetrag|endbetrag|rechnungsbetrag|zahlbetrag|zu bezahlen|zu zahlen|zahlen|bezahlen|betrag|montant|a payer|amount due|grand total|importo)\b/
const SUBTOTAL_WORDS = /\b(zwischensumme|zwischentotal|subtotal|sous-total|sous total|subtotale)\b/
const PAYMENT_WORDS =
  /\b(bar|cash|karte|kartenzahlung|twint|maestro|visa|mastercard|master card|amex|postfinance|debit|kredit\w*|ec|bezahlt|paid|payé|paye|v pay|vpay|apple pay|google pay)\b/

function findBetrag(lines: string[]): { value: number; how: 'total' | 'zahlung' | 'groesster' } | undefined {
  type Cand = { value: number; prio: number }
  const cands: Cand[] = []
  for (let i = 0; i < lines.length; i++) {
    const n = norm(lines[i])
    const ignore = IGNORE_AMOUNT.test(n) && !(INCL_VAT.test(n) && TOTAL_WORDS.test(n))
    if (ignore) continue
    let prio = 1
    if (SUBTOTAL_WORDS.test(n)) prio = 2
    else if (TOTAL_WORDS.test(n)) prio = 4
    else if (PAYMENT_WORDS.test(n)) prio = 3
    let amounts = findAmounts(lines[i]).filter((a) => !a.negative && a.value > 0 && a.value < 1_000_000)
    // Schlüsselwort ohne Betrag → Betrag steht oft auf der nächsten Zeile (Spalten getrennt erkannt)
    if (!amounts.length && prio > 1 && i + 1 < lines.length && !/[a-z]{3,}/i.test(lines[i + 1].replace(/\b(chf|fr)\b/gi, ''))) {
      amounts = findAmounts(lines[i + 1]).filter((a) => !a.negative && a.value > 0)
    }
    if (!amounts.length) continue
    cands.push({ value: Math.max(...amounts.map((a) => a.value)), prio })
  }
  if (!cands.length) return undefined
  const best = Math.max(...cands.map((c) => c.prio))
  // Fallback (nur Artikelzeilen): grösster plausibler Betrag
  const top = cands.filter((c) => c.prio === best)
  const value = Math.max(...top.map((c) => c.value))
  return { value, how: best === 4 ? 'total' : best >= 2 ? 'zahlung' : 'groesster' }
}

// ---------- Daten ----------

const MONTHS: Record<string, number> = {
  jan: 1, januar: 1, janvier: 1, january: 1, jänner: 1, jaenner: 1,
  feb: 2, februar: 2, fevrier: 2, février: 2, february: 2, fév: 2, fev: 2,
  mär: 3, mar: 3, maer: 3, märz: 3, maerz: 3, marz: 3, mars: 3, march: 3,
  apr: 4, april: 4, avril: 4, avr: 4,
  mai: 5, may: 5,
  jun: 6, juni: 6, juin: 6, june: 6,
  jul: 7, juli: 7, juillet: 7, july: 7, juil: 7,
  aug: 8, august: 8, août: 8, aout: 8,
  sep: 9, sept: 9, september: 9, septembre: 9,
  okt: 10, oct: 10, oktober: 10, octobre: 10, october: 10,
  nov: 11, november: 11, novembre: 11,
  dez: 12, dec: 12, dezember: 12, décembre: 12, decembre: 12, december: 12, déc: 12,
}
const MONTH_ALT = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')

interface FoundDate {
  iso: string
  line: number
}

/** Alle gültigen Daten in einer Zeile (Uhrzeiten werden ignoriert). */
export function findDates(line: string): string[] {
  const s = fixDigits(line)
  const out: { iso: string; pos: number }[] = []
  const push = (iso: string | null, pos: number) => iso && out.push({ iso, pos })
  // 2026-12-08
  for (const m of s.matchAll(/(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g)) push(toISO(+m[1], +m[2], +m[3]), m.index!)
  // 08.12.2026 · 8.12.26 · 08/12/2026 · 08-12-2026
  for (const m of s.matchAll(/(?<![\d.])(\d{1,2}) ?([./-]) ?(\d{1,2}) ?\2 ?(\d{4}|\d{2})(?![\d])/g)) {
    if (m[2] === '-' && m[4].length === 2) continue
    push(toISO(+m[4], +m[3], +m[1]), m.index!)
  }
  // 12. Dez 2026 · 12. Dezember 2026 · 1 décembre 2026 · Dec 12, 2026
  const re1 = new RegExp(`(?<!\\d)(\\d{1,2})\\.?\\s?(${MONTH_ALT})\\.?\\s?(\\d{4})(?!\\d)`, 'gi')
  for (const m of s.matchAll(re1)) push(toISO(+m[3], MONTHS[m[2].toLowerCase()], +m[1]), m.index!)
  const re2 = new RegExp(`\\b(${MONTH_ALT})\\.?\\s(\\d{1,2}),?\\s(\\d{4})(?!\\d)`, 'gi')
  for (const m of s.matchAll(re2)) push(toISO(+m[3], MONTHS[m[1].toLowerCase()], +m[2]), m.index!)
  return out.sort((a, b) => a.pos - b.pos).map((d) => d.iso)
}

const DATE_WORDS = /\b(datum|date|kaufdatum|rechnungsdatum|belegdatum|verkaufsdatum|lieferdatum|bestelldatum|data|le)\b/
const END_WORDS =
  /(g[uü]ltig bis|gueltig bis|garantie bis|garantieende|garantie endet|ablauf\w*|l[aä]uft ab|k[uü]ndbar bis|kuendbar bis|k[uü]ndigung bis|k[uü]ndigen bis|k[uü]ndigungstermin|vertragsende|vertragsablauf|laufzeit bis|befristet bis|umtausch bis|r[uü]ckgabe bis|valable jusqu|valid until|valid thru|expires?|expiry|bis zum|bis am|\bende\b)/
const OTHER_DATE_WORDS = /\b(f[aä]llig|zahlbar|zahlungsfrist|geburtsdatum|due|echeance|échéance|periode|zeitraum|von|ab)\b/

function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}

// ---------- Titel ----------

type Brand = { name: string; re: RegExp; abo?: boolean; header?: boolean }

/** Bekannte Firmen. OCR-tolerant: Ziffern werden vorher zu Buchstaben normalisiert (0→o, 1→i, 5→s). */
const BRANDS: Brand[] = [
  ['Digitec Galaxus', /\bdigitec ?galaxus\b/],
  ['Coop Pronto', /\bcoop ?pronto\b/],
  ['Coop City', /\bcoop ?city\b/],
  ['Coop Vitality', /\bcoop ?vitality\b/],
  ['Migrolino', /\bmigrolino\b/],
  ['Migros', /\bm[il]gr[o0][s5]\b|\bmigros\w*/],
  ['Coop', /\bc[o0][o0]p\b/],
  ['Denner', /\bdenner\b/],
  ['Aldi', /\ba[il]d[il]( suisse)?\b/],
  ['Lidl', /\b[il]id[il]\b/],
  ['Manor', /\bmanor\b/],
  ['Interdiscount', /\binter ?discount\b/],
  ['Digitec', /\bdigitec\b/],
  ['Galaxus', /\bgalaxus\b/],
  ['MediaMarkt', /\bmedia ?markt\b/],
  ['Microspot', /\bmicrospot\b/],
  ['Brack', /\bbrack\.ch\b|\bbrack alltron\b/],
  ['Fust', /\bfust\b/],
  ['IKEA', /\bikea\b/],
  ['Jumbo', /\bjumbo\b/],
  ['Hornbach', /\bhornbach\b/],
  ['Bauhaus', /\bbauhaus\b/],
  ['OBI', /\bobi\b/],
  ['Do it + Garden', /\bdo it ?\+? ?garden\b/],
  ['Ochsner Sport', /\bochsner( sport)?\b/],
  ['Decathlon', /\bdecathlon\b/],
  ['Landi', /\blandi\b/],
  ['Volg', /\bvolg\b/],
  ['Spar', /\bspar\b(?! ?(sie|en))/],
  ['Globus', /\bglobus\b/],
  ['Jelmoli', /\bjelmoli\b/],
  ['H&M', /\bh ?& ?m\b|\bhennes\b/],
  ['Zara', /\bzara\b/],
  ['Zalando', /\bzalando\b/],
  ['Dosenbach', /\bdosenbach\b/],
  ['Mobilezone', /\bmobilezone\b/],
  ['Conforama', /\bconforama\b/],
  ['Pfister', /\bpfister\b/],
  ['Ottos', /\botto'?s\b/],
  ['Müller', /\bm[uü]ller drogerie|\bdrogerie m[uü]ller\b/],
  ['dm', /\bdm[- ]drogerie\b/],
  ['Amavita', /\bamavita\b/],
  ['Sun Store', /\bsun ?store\b/],
  ['Fielmann', /\bfielmann\b/],
  ['Orell Füssli', /\borell f[uü]e?ssli\b/],
  ['Ex Libris', /\bex ?libris\b/],
  ['Apple', /\bapple (store|retail|distribution|inc)\b/],
  ['Amazon', /\bamazon\b/],
  ['Valora', /\bvalora\b|\bk kiosk\b/],
  ['McDonald’s', /\bmc ?donald'?s\b/],
  ['Starbucks', /\bstarbucks\b/],
  ['SBB', /\bsbb\b|\bcff\b/],
  ['Swisscom', /\bswisscom\b/, true],
  ['Sunrise', /\bsunrise\b/, true],
  ['Salt', /\bsalt (mobile|ltd|sa|ag)\b|\bsalt\.ch\b/, true],
  ['Wingo', /\bwingo\b/, true],
  ['Yallo', /\byallo\b/, true],
  ['Spotify', /\bspotify\b/, true],
  ['Netflix', /\bnetflix\b/, true],
  ['Disney+', /\bdisney ?\+|\bdisney plus\b/, true],
  ['YouTube Premium', /\byoutube premium\b/, true],
  ['Teleboy', /\bteleboy\b/, true],
  ['Zattoo', /\bzattoo\b/, true],
  ['Helsana', /\bhelsana\b/, true],
  ['CSS', /\bcss (versicherung|kranken)/, true],
  ['Swica', /\bswica\b/, true],
  ['Sanitas', /\bsanitas\b/, true],
  ['Mobiliar', /\bmobiliar\b/, true],
  ['AXA', /\baxa\b/, true],
  ['Allianz', /\ballianz\b/, true],
  ['Baloise', /\bbaloise\b/, true],
  ['Fitnesspark', /\bfitnesspark\b/, true],
  ['Update Fitness', /\bupdate fitness\b/, true],
].map(([name, re, abo]) => ({ name: name as string, re: re as RegExp, abo: abo as boolean | undefined }))

/** Kurze, mehrdeutige Namen nur in den ersten Zeilen akzeptieren. */
const HEADER_ONLY = new Set(['Spar', 'OBI', 'Jumbo', 'Landi', 'Zara', 'Amazon', 'Apple', 'AXA'])

/** Normalisiert eine Zeile für den Firmenvergleich; liefert Varianten für die 1→i/l-Verwechslung. */
function brandKeys(line: string): string[] {
  const k = norm(line)
    .replace(/(?<=[a-z])0|0(?=[a-z])/g, 'o')
    .replace(/(?<=[a-z])5|5(?=[a-z])/g, 's')
    .replace(/[^a-z0-9&+'.|\s-]/g, ' ')
    .replace(/\s+/g, ' ')
  const one = /(?<=[a-z])[1|]|[1|](?=[a-z])/g
  if (!one.test(k)) return [k]
  return [k.replace(one, 'i'), k.replace(one, 'l')]
}

const GENERIC_SHOP = /\b(apotheke|drogerie|b[aä]ckerei|metzgerei|confiserie|optik|garage|velo\w*|restaurant|caf[eé]|bistro|pizzeria|kiosk|blumen\w*|buchhandlung|pharmacie|boulangerie)\b/i

const SKIP_TITLE =
  /\b(quittung|beleg|kassenbon|kassenzettel|kassenbeleg|rechnung|invoice|receipt|facture|ticket|bon|kunde|kunden\w*|kasse|filiale|mwst|uid|che-|tel|telefon|fax|e-?mail|www|http|datum|date|zeit|uhr|seite|page|nr\.?|nummer|bedient|vielen dank|danke|merci|willkommen|bienvenue|herzlich|original|kopie|copy|lieferschein|auftrag|bestellung|order)\b|@|\.ch\b|\.com\b/i
const ADDRESS =
  /\b\d{4}\s+[A-ZÄÖÜ][a-zäöüé]+|\b[a-zäöüé-]*(strasse|str\.|gasse|weg|platz|allee|ring|quai|rain|halde|rue|via|avenue|chemin)\s*\d|\bpostfach\b|\bcase postale\b|\+41|\b0\d{2}\s?\d{3}\s?\d{2}\s?\d{2}\b/i

function cleanTitle(s: string): string {
  let t = s
    .replace(/[|_*=#~<>«»"“”]+/g, ' ')
    .replace(/\b(ag|gmbh|sa|s\.a\.|sàrl|sarl|ltd|inc|kg|co\.?)\b\.?/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-.,:;]+|[\s\-.,:;]+$/g, '')
  if (t.length > 3 && t === t.toUpperCase()) {
    t = t.toLocaleLowerCase('de-CH').replace(/(^|[\s\-/(])(\p{L})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase('de-CH'))
  }
  return t.slice(0, 50).trim()
}

function findTitel(lines: string[]): { titel: string; how: 'bekannt' | 'erste-zeile'; abo?: boolean } | undefined {
  const keys = lines.map(brandKeys)
  const HEADER = 6
  for (const pass of [0, 1] as const) {
    const range = pass === 0 ? keys.slice(0, HEADER) : keys
    for (const variants of range) {
      for (const b of BRANDS) {
        if (pass === 1 && HEADER_ONLY.has(b.name)) continue
        if (variants.some((k) => b.re.test(k))) return { titel: b.name, how: 'bekannt', abo: b.abo }
      }
    }
  }
  // Apotheke, Bäckerei … → ganze Kopfzeile als Name
  for (const l of lines.slice(0, HEADER)) {
    if (GENERIC_SHOP.test(l) && !ADDRESS.test(l) && l.length <= 45) {
      const t = cleanTitle(l)
      if (t.length >= 3) return { titel: t, how: 'erste-zeile' }
    }
  }
  for (const l of lines.slice(0, 10)) {
    const letters = (l.match(/\p{L}/gu) ?? []).length
    if (letters < 3 || letters / l.replace(/\s/g, '').length < 0.6) continue
    if (SKIP_TITLE.test(l) || ADDRESS.test(l) || findDates(l).length || findAmounts(l).length) continue
    if (/^(herr|frau|monsieur|madame|mr|mrs)\b/i.test(l)) continue
    const t = cleanTitle(l)
    if (t.length >= 3 && /\p{L}{3}/u.test(t)) return { titel: t, how: 'erste-zeile' }
  }
  return undefined
}

// ---------- Typ ----------

const GARANTIE = /(garantie|garantieschein|herstellergarantie|warranty|gew[aä]hrleistung|gewaehrleistung|garanzia)/g
const GARANTIE_FALSE = /garantie\w*\s+(nur\s+)?(mit|gegen)\s+(quittung|beleg|kassenbon|kassenzettel)|(quittung|beleg)\s+(f[uü]r|als)\s+garantie/g
const ABO =
  /(\babo\b|\babos\b|\babo-|abonnement|subscription|\bvertrag\w*|monatlich|j[aä]hrlich|pro monat|\/ ?monat|\/ ?mt\b|k[uü]ndigung\w*|kuendigung\w*|k[uü]ndbar|laufzeit|mindestlaufzeit|mitgliedschaft|membership|mensuel|annuel|resiliation|résiliation)/g

function count(re: RegExp, s: string): number {
  return (s.match(re) ?? []).length
}

// ---------- Garantiedauer ----------

const UNIT = String.raw`(jahre?n?|jahres|j\.|monate?n?|monats|mte?\.?|mt\.?|years?|yrs?|months?|ans?|mois)`
const DUR1 = new RegExp(String.raw`(\d{1,2})\s?-?\s?${UNIT}[\s-]*(hersteller|werks|fabrik|händler|haendler)?-?(garantie|warranty|gew[aä]hrleistung)`, 'i')
const DUR2 = new RegExp(String.raw`(garantie|warranty|gew[aä]hrleistung)\w*[^\d\n]{0,25}?(\d{1,2})\s?-?\s?${UNIT}(?![a-z])`, 'i')

function months(n: number, unit: string): number | undefined {
  const u = unit.toLowerCase()
  const m = /^(j|y|an)/.test(u) ? n * 12 : n
  return m >= 1 && m <= 120 ? m : undefined
}

function findGarantieMonate(text: string): number | undefined {
  for (const line of text.split('\n')) {
    const s = fixDigits(line)
    const a = DUR1.exec(s)
    if (a) return months(+a[1], a[2])
    const b = DUR2.exec(s)
    if (b) return months(+b[2], b[3])
  }
  return undefined
}

// ---------- Hauptfunktion ----------

export function parseReceipt(text: string, today: Date = new Date()): ParsedReceipt {
  const res: ParsedReceipt = { confidence: {} }
  const lines = splitLines(text ?? '')
  if (!lines.length) return res
  const todayIso = todayISO(today)
  const maxDate = addDaysISO(todayIso, 1)
  const minDate = addDaysISO(todayIso, -365 * 30)
  const full = norm(lines.join('\n'))

  // Titel
  const t = findTitel(lines)
  if (t) {
    res.titel = t.titel
    res.confidence.titel = t.how
  }

  // Betrag
  const b = findBetrag(lines)
  if (b) {
    res.betrag = b.value
    res.confidence.betrag = b.how
  }

  // Typ
  const g = count(GARANTIE, full) - count(GARANTIE_FALSE, full)
  const a = count(ABO, full) + (t?.abo ? 1 : 0)
  if (g > 0 && g >= a) res.typ = 'garantie'
  else if (a > 0) res.typ = 'abo'
  else res.typ = 'quittung'
  res.confidence.typ = res.typ === 'quittung' ? 'standard' : 'stichwort'

  // Daten
  const all: (FoundDate & { end: boolean; dateWord: boolean })[] = []
  for (let i = 0; i < lines.length; i++) {
    const n = norm(lines[i])
    let ds = findDates(lines[i])
    let end = END_WORDS.test(n)
    // "Garantie bis:" und Datum auf der nächsten Zeile
    if (!ds.length && end && i + 1 < lines.length && findDates(lines[i + 1]).length) {
      ds = findDates(lines[i + 1])
      i++
    } else if (ds.length && !end && i > 0 && END_WORDS.test(norm(lines[i - 1])) && !findDates(lines[i - 1]).length) {
      end = true
    }
    const dateWord = DATE_WORDS.test(n) && !OTHER_DATE_WORDS.test(n)
    for (const iso of ds) all.push({ iso, line: i, end, dateWord })
  }

  const purchase = all.filter((d) => !d.end && d.iso <= maxDate && d.iso >= minDate)
  const other = purchase.filter((d) => !OTHER_DATE_WORDS.test(norm(lines[d.line])))
  const pick = purchase.find((d) => d.dateWord) ?? other[0] ?? purchase[0]
  if (pick) {
    res.kaufDatum = pick.iso
    res.confidence.kaufDatum = pick.dateWord ? 'datum-wort' : 'erstes'
  }

  const explicitEnd = all.find((d) => d.end && (!res.kaufDatum || d.iso > res.kaufDatum))
  if (explicitEnd) {
    res.ablaufDatum = explicitEnd.iso
    res.confidence.ablaufDatum = 'explizit'
  }
  if (res.typ === 'garantie') {
    const gm = findGarantieMonate(text)
    if (gm) {
      res.garantieMonate = gm
      if (!res.ablaufDatum && res.kaufDatum) {
        res.ablaufDatum = addMonthsISO(res.kaufDatum, gm)
        res.confidence.ablaufDatum = 'garantiedauer'
      }
    }
  }
  return res
}
