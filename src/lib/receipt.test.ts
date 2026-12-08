import { describe, expect, it } from 'vitest'
import { addMonthsISO, findAmounts, findDates, parseReceipt } from './receipt'

const TODAY = new Date(2026, 11, 8, 12) // 08.12.2026

const MIGROS = `
MIGR0S
Genossenschaft Migros Zürich
M Bahnhofstrasse 12, 8001 Zürich
Tel. 044 123 45 67
Bio Milch 1l              1.95
Ruchbrot 500g             2.80
Bananen  1.234 kg x 2.90  3.58
Aktion -20%              -0.72
Rüebli                    1.80
TOTAL CHF                 9.41
Karte Maestro             9.41
MWST  Satz   Brutto  Netto  MWST
A   2.60%    9.41    9.17   0.24
Cumulus Punkte: 9
04.12.2026 17:43  Kasse 3  Bon 4711
`

const COOP = `
C00P
Coop Genossenschaft
Filiale Winterthur Bahnhof
Datum: 06.12.26 Zeit: 08:15
Kaffee Bohnen 1kg       14.95
Gipfeli 4 Stk            3.60
Zwischensumme           18.55
Supercard Rabatt         -1.00
Total                   17.55
Bar                     20.00
Rückgeld                 2.45
MWST-Nr CHE-116.317.986 MWST
`

const DENNER = `
DENNER AG
Kassenbeleg
Rotwein Rioja 75cl    1O.95
Chips 300g             3.5O
Total CHF             14,45
TWINT                 14,45
02/12/2026
Vielen Dank für Ihren Einkauf
`

const DIGITEC = `
Rechnung
digitec Galaxus AG
Pfingstweidstrasse 60b
8005 Zürich
Rechnungsdatum: 15. Nov 2026
Kundennummer 123456
Pos Artikel             Menge   Preis
1 Sony WH-1000XM6 Kopfhörer  1   379.00
2 Versand                    1     0.00
Total CHF                     379.00
inkl. MWST 8.1%                28.40
Garantie: 2 Jahre Herstellergarantie
Seriennummer 5098432
`

const SWISSCOM = `
Swisscom (Schweiz) AG
Postfach, 3050 Bern
Ihre Rechnung vom 01.12.2026
Abo blue Mobile M         CHF 65.00 / Monat
Mindestlaufzeit 12 Monate
Total zu bezahlen         CHF 65.00
Zahlbar bis 31.12.2026
Kündigungsfrist 2 Monate, kündbar bis 30.04.2027
`

const FRENCH = `
PHARMACIE DU LAC
Rue du Lac 4, 1003 Lausanne
Ticket 0815
Date: 03/12/2026
Dafalgan 1g         8.90
Bepanthen          12.40
TOTAL A PAYER  CHF 21.30
dont TVA 2.6%       0.54
Merci de votre visite
`

const APOSTROPHE = `
Interdiscount
Herzlich willkommen
Datum 28.11.2026
Waschmaschine V-Zug Adora   1’849.00
Lieferung                      50.00
Altgeräte-Entsorgung           0.-
Total CHF                   1'899.-
Garantieschein
2 Jahre Garantie ab Kaufdatum
`

const MWST_BIG = `
Bäckerei Meier GmbH
Hauptstrasse 5
6000 Luzern
Quittung Nr. 2211
07.12.2026
2 Gipfeli            3.20
1 Zopf               6.80
MWST 2.6% von 1'250.00 = 32.50
Total                10.00
Gegeben              50.00
Retour               40.00
`

const ENGLISH_SUB = `
Spotify AB
Receipt
Date: Dec 1, 2026
Spotify Premium Individual monthly subscription
Amount due CHF 13.95
Next billing date: Jan 1, 2027
`

const MESSY = `
| ~~ L1DL Schweiz ~~ |
Weinfelden
4  x  Joghurt   2.36
Olivenöl        8.99
Summe         11 , 35
EC-Karte      11.35
Datum O8.12.2O26  Uhrzeit 10:12
`

describe('Beträge', () => {
  it('Formate', () => {
    expect(findAmounts('CHF 12.50').map((a) => a.value)).toEqual([12.5])
    expect(findAmounts('12,50').map((a) => a.value)).toEqual([12.5])
    expect(findAmounts("1'234.50").map((a) => a.value)).toEqual([1234.5])
    expect(findAmounts('1’234.50').map((a) => a.value)).toEqual([1234.5])
    expect(findAmounts('12.50 CHF').map((a) => a.value)).toEqual([12.5])
    expect(findAmounts('Fr. 12.50').map((a) => a.value)).toEqual([12.5])
    expect(findAmounts('Total 120.-').map((a) => a.value)).toEqual([120])
    expect(findAmounts('Rabatt 1.50-')[0]).toEqual({ value: 1.5, negative: true })
    expect(findAmounts('CHF 120')[0].value).toBe(120)
    expect(findAmounts('1.234,50')[0].value).toBe(1234.5)
  })
  it('Daten, Prozente und Uhrzeiten sind keine Beträge', () => {
    expect(findAmounts('08.12.2026')).toEqual([])
    expect(findAmounts('MWST 8.10%')).toEqual([])
    expect(findAmounts('17:43')).toEqual([])
  })
})

describe('Daten', () => {
  it('Formate', () => {
    expect(findDates('08.12.2026')).toEqual(['2026-12-08'])
    expect(findDates('8.12.26 12:30')).toEqual(['2026-12-08'])
    expect(findDates('08/12/2026')).toEqual(['2026-12-08'])
    expect(findDates('2026-12-08')).toEqual(['2026-12-08'])
    expect(findDates('12. Dez 2026')).toEqual(['2026-12-12'])
    expect(findDates('12. Dezember 2026')).toEqual(['2026-12-12'])
    expect(findDates('3. März 2025')).toEqual(['2025-03-03'])
    expect(findDates('Dec 1, 2026')).toEqual(['2026-12-01'])
    expect(findDates('1 décembre 2026')).toEqual(['2026-12-01'])
    expect(findDates('31.02.2026')).toEqual([])
  })
  it('Monate addieren (Monatsende)', () => {
    expect(addMonthsISO('2026-12-08', 24)).toBe('2028-12-08')
    expect(addMonthsISO('2024-01-31', 1)).toBe('2024-02-29')
  })
})

describe('parseReceipt', () => {
  it('Migros mit OCR-Fehler im Namen, Rabatt, MWST-Tabelle', () => {
    const r = parseReceipt(MIGROS, TODAY)
    expect(r.titel).toBe('Migros')
    expect(r.betrag).toBe(9.41)
    expect(r.kaufDatum).toBe('2026-12-04')
    expect(r.typ).toBe('quittung')
    expect(r.ablaufDatum).toBeUndefined()
    expect(r.notizen).toBeUndefined()
  })

  it('Coop: Total statt Bar/Zwischensumme, Rückgeld ignoriert, 2-stelliges Jahr', () => {
    const r = parseReceipt(COOP, TODAY)
    expect(r.titel).toBe('Coop')
    expect(r.betrag).toBe(17.55)
    expect(r.kaufDatum).toBe('2026-12-06')
    expect(r.typ).toBe('quittung')
  })

  it('Denner: O statt 0, Komma, Datum mit Schrägstrich', () => {
    const r = parseReceipt(DENNER, TODAY)
    expect(r.titel).toBe('Denner')
    expect(r.betrag).toBe(14.45)
    expect(r.kaufDatum).toBe('2026-12-02')
  })

  it('Digitec-Rechnung mit 2 Jahren Garantie', () => {
    const r = parseReceipt(DIGITEC, TODAY)
    expect(r.titel).toBe('Digitec Galaxus')
    expect(r.betrag).toBe(379)
    expect(r.typ).toBe('garantie')
    expect(r.kaufDatum).toBe('2026-11-15')
    expect(r.garantieMonate).toBe(24)
    expect(r.ablaufDatum).toBe('2028-11-15')
    expect(r.confidence.ablaufDatum).toBe('garantiedauer')
  })

  it('Swisscom-Abo mit Kündigungsfrist und kündbar-bis-Datum', () => {
    const r = parseReceipt(SWISSCOM, TODAY)
    expect(r.titel).toBe('Swisscom')
    expect(r.typ).toBe('abo')
    expect(r.betrag).toBe(65)
    expect(r.kaufDatum).toBe('2026-12-01')
    expect(r.ablaufDatum).toBe('2027-04-30')
  })

  it('Französisch: Pharmacie, TOTAL A PAYER, TVA ignoriert', () => {
    const r = parseReceipt(FRENCH, TODAY)
    expect(r.titel).toBe('Pharmacie Du Lac')
    expect(r.betrag).toBe(21.3)
    expect(r.kaufDatum).toBe('2026-12-03')
    expect(r.typ).toBe('quittung')
  })

  it('Apostroph-Tausender, ".-" und Garantieschein', () => {
    const r = parseReceipt(APOSTROPHE, TODAY)
    expect(r.titel).toBe('Interdiscount')
    expect(r.betrag).toBe(1899)
    expect(r.typ).toBe('garantie')
    expect(r.kaufDatum).toBe('2026-11-28')
    expect(r.ablaufDatum).toBe('2028-11-28')
  })

  it('MWST-Zeile mit grösserem Betrag und «Gegeben» werden ignoriert', () => {
    const r = parseReceipt(MWST_BIG, TODAY)
    expect(r.titel).toBe('Bäckerei Meier')
    expect(r.betrag).toBe(10)
    expect(r.kaufDatum).toBe('2026-12-07')
  })

  it('Englisches Abo: Amount due, Datum «Dec 1, 2026», nächste Abrechnung ist kein Kaufdatum', () => {
    const r = parseReceipt(ENGLISH_SUB, TODAY)
    expect(r.titel).toBe('Spotify')
    expect(r.typ).toBe('abo')
    expect(r.betrag).toBe(13.95)
    expect(r.kaufDatum).toBe('2026-12-01')
  })

  it('Viel OCR-Rauschen: L1DL, «11 , 35», O statt 0 im Datum', () => {
    const r = parseReceipt(MESSY, TODAY)
    expect(r.titel).toBe('Lidl')
    expect(r.betrag).toBe(11.35)
    expect(r.kaufDatum).toBe('2026-12-08')
  })

  it('Datum in ferner Zukunft wird nicht als Kaufdatum genommen', () => {
    const r = parseReceipt('Laden XY\nDatum 08.12.2031\n07.12.2026\nTotal 5.00', TODAY)
    expect(r.kaufDatum).toBe('2026-12-07')
  })

  it('Garantie ohne Dauer → kein Ablaufdatum erfinden', () => {
    const r = parseReceipt('Fust\nGarantieschein\nDatum 01.12.2026\nTotal 499.00', TODAY)
    expect(r.typ).toBe('garantie')
    expect(r.ablaufDatum).toBeUndefined()
  })

  it('«Garantie nur mit Quittung» macht aus einem Einkauf keine Garantie', () => {
    const r = parseReceipt('Manor\nTotal 29.90\nUmtausch und Garantie nur mit Quittung', TODAY)
    expect(r.typ).toBe('quittung')
  })

  it('explizites «Garantie bis»-Datum gewinnt', () => {
    const r = parseReceipt('Media Markt\n01.06.2026\nGarantie bis: 01.06.2029\n3 Jahre Garantie\nTotal 899.00', TODAY)
    expect(r.titel).toBe('MediaMarkt')
    expect(r.kaufDatum).toBe('2026-06-01')
    expect(r.ablaufDatum).toBe('2029-06-01')
    expect(r.confidence.ablaufDatum).toBe('explizit')
  })

  it('Ohne Schlüsselwort: grösster plausibler Betrag', () => {
    const r = parseReceipt('Velo Müller\nKette 39.00\nService 85.00\nBremsen 24.50', TODAY)
    expect(r.betrag).toBe(85)
    expect(r.confidence.betrag).toBe('groesster')
    expect(r.titel).toBe('Velo Müller')
  })

  it('Leerer Text', () => {
    expect(parseReceipt('', TODAY)).toEqual({ confidence: {} })
  })
})
