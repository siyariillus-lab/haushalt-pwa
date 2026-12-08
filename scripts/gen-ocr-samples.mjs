// Erzeugt synthetische Beleg-Fotos (leicht gedreht, graues Papier, Rauschen) für den OCR-Test.
// Ausführen: node scripts/gen-ocr-samples.mjs [fontDir]  → scripts/fixtures/receipt-*.png
import { Resvg } from '@resvg/resvg-js'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const outDir = fileURLToPath(new URL('./fixtures/', import.meta.url))
mkdirSync(outDir, { recursive: true })
const fontDir = process.argv[2] ?? fileURLToPath(new URL('../.cache/fontroot/usr/share/fonts', import.meta.url))

// Deterministischer Zufall → reproduzierbare Bilder
let seed = 42
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function receipt({ lines, rotate, width = 760, font = 'DejaVu Sans Mono', size = 26, paper = '#efece4', ink = '#2a2a2a' }) {
  const lh = size * 1.45
  const h = Math.round(lines.length * lh + 160)
  const W = width + 200
  const H = h + 200
  const noise = Array.from({ length: 900 }, () => {
    const x = (rnd() * W).toFixed(1)
    const y = (rnd() * H).toFixed(1)
    const g = Math.round(120 + rnd() * 100)
    return `<circle cx="${x}" cy="${y}" r="${(rnd() * 1.4 + 0.3).toFixed(1)}" fill="rgb(${g},${g},${g})" opacity="0.5"/>`
  }).join('')
  const text = lines
    .map((l, i) => {
      const bold = l.startsWith('**')
      const t = bold ? l.slice(2) : l
      return `<text x="${100 + 40}" y="${100 + 90 + i * lh}" font-family="${font}" font-size="${bold ? size * 1.35 : size}" ${bold ? 'font-weight="bold"' : ''} fill="${ink}" xml:space="preserve">${esc(t)}</text>`
    })
    .join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#5b5f66"/>
  <g transform="rotate(${rotate} ${W / 2} ${H / 2})">
    <rect x="100" y="100" width="${width}" height="${h}" fill="${paper}"/>
    ${text}
  </g>
  ${noise}
</svg>`
}

const samples = {
  migros: {
    rotate: -1.8,
    lines: [
      '**        MIGROS',
      'Genossenschaft Migros Zürich',
      'Bahnhofstrasse 12, 8001 Zürich',
      '',
      'Bio Vollmilch 1l              1.95',
      'Ruchbrot 500g                 2.80',
      'Bananen 1.234 kg              3.58',
      'Rüebli Bund                   1.80',
      'Emmentaler 250g               5.20',
      '-----------------------------------',
      'TOTAL CHF                    15.33',
      'Karte Maestro                15.33',
      '',
      'MWST  Satz   Brutto  Netto   MWST',
      'A     2.60%   15.33  14.94   0.39',
      '',
      '04.12.2026 17:43  Kasse 3  Bon 4711',
    ],
  },
  digitec: {
    rotate: 1.2,
    font: 'DejaVu Sans',
    size: 24,
    width: 820,
    paper: '#f6f6f3',
    lines: [
      '**Digitec Galaxus AG',
      'Pfingstweidstrasse 60b, 8005 Zürich',
      '',
      'Rechnung Nr. 88123456',
      'Rechnungsdatum: 15.11.2026',
      '',
      'Sony WH-1000XM6 Kopfhörer        379.00',
      'Versand                             0.00',
      '',
      'Total CHF                        379.00',
      'inkl. MWST 8.1%                   28.40',
      '',
      'Garantie: 2 Jahre Herstellergarantie',
      'Seriennummer 5098432',
    ],
  },
  coop: {
    rotate: -0.7,
    size: 25,
    lines: [
      '**          COOP',
      'Filiale Winterthur Bahnhof',
      'Datum: 06.12.26   Zeit: 08:15',
      '',
      "Kaffee Bohnen 1kg            14.95",
      'Gipfeli 4 Stk                 3.60',
      "Raclettekäse                  1'012.00",
      'Zwischensumme             1’030.55',
      'Rabatt Supercard             -1.00',
      'Total                     1’029.55',
      'Bar                       1’050.00',
      'Rückgeld                     20.45',
    ],
  },
}

for (const [name, s] of Object.entries(samples)) {
  const r = new Resvg(receipt(s), { font: { loadSystemFonts: false, fontDirs: [fontDir], defaultFontFamily: 'DejaVu Sans' } })
  const png = r.render().asPng()
  writeFileSync(`${outDir}receipt-${name}.png`, png)
  console.log(`receipt-${name}.png`, png.length, 'Bytes')
}
if (!existsSync(fontDir)) console.warn('Achtung: Schriftordner fehlt:', fontDir)
