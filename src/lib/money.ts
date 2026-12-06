/**
 * Liest einen CHF-Betrag. Akzeptiert Komma oder Punkt, Schweizer Tausender-Apostroph,
 * "12.-" und optional "CHF"/"Fr." davor. Gibt null bei leerer Eingabe zurück,
 * NaN bei ungültiger Eingabe.
 */
export function parseCHF(input: string): number | null {
  let s = input.trim()
  if (!s) return null
  s = s.replace(/^(chf|fr\.?|sfr\.?)\s*/i, '').replace(/\s*(chf|fr\.?)$/i, '')
  s = s.replace(/[’'\s  ]/g, '')
  s = s.replace(/[.,]-+$/, '')
  if (/^\d+,\d+$/.test(s) || /^\d+\.\d+$/.test(s) || /^\d+$/.test(s)) {
    const n = parseFloat(s.replace(',', '.'))
    return Math.round(n * 100) / 100
  }
  // "1.234,50" oder "1,234.50"
  const m = /^(\d{1,3}(?:[.,]\d{3})+)([.,]\d{1,2})?$/.exec(s)
  if (m) {
    const intPart = m[1].replace(/[.,]/g, '')
    const dec = m[2] ? m[2].slice(1) : '0'
    if (m[2] && m[2][0] === m[1][m[1].length - 4]) return NaN
    return Math.round(parseFloat(`${intPart}.${dec}`) * 100) / 100
  }
  return NaN
}

const fmt = new Intl.NumberFormat('de-CH', { style: 'currency', currency: 'CHF' })

/** "CHF 1’234.50" */
export function formatCHF(value: number): string {
  return fmt.format(value)
}

/** Für das Eingabefeld beim Bearbeiten: "12.50" */
export function betragToInput(value: number | null): string {
  return value == null ? '' : value.toFixed(2)
}
