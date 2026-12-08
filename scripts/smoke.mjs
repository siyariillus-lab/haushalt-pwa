// Smoke-Test + Screenshots (390x844). Voraussetzung: `npm run preview` läuft.
// Aufruf: PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright node scripts/smoke.mjs http://127.0.0.1:4317/haushalt-pwa/
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const url = process.argv[2] ?? 'http://127.0.0.1:4173/'
const outDir = fileURLToPath(new URL('../docs/screenshots/', import.meta.url))
const iconPath = fileURLToPath(new URL('../public/pwa-512x512.png', import.meta.url))
const fixture = (n) => fileURLToPath(new URL(`./fixtures/receipt-${n}.png`, import.meta.url))
mkdirSync(outDir, { recursive: true })

const iso = (d) => d.toISOString().slice(0, 10)
const addDays = (n) => {
  const d = new Date()
  d.setHours(12)
  d.setDate(d.getDate() + n)
  return iso(d)
}

const browser = await chromium.launch()
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'de-CH',
  colorScheme: 'dark',
})
// Keine Requests an fremde Hosts (CDN etc.) – gilt auch für Worker und Service Worker
const external = []
const ocrRequests = []
ctx.on('request', (r) => {
  const u = new URL(r.url())
  if (u.protocol === 'data:' || u.protocol === 'blob:') return
  if (u.hostname !== '127.0.0.1') external.push(r.url())
  if (u.pathname.includes('/ocr/')) ocrRequests.push(u.pathname)
})
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`))

const shot = async (name) => {
  await page.waitForTimeout(350)
  await page.locator('[role=status]').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
  await page.screenshot({ path: `${outDir}${name}.png` })
  console.log('screenshot', name)
}
const check = (cond, msg) => {
  if (!cond) throw new Error(`FEHLER: ${msg}`)
  console.log('ok  ', msg)
}

await page.goto(url, { waitUntil: 'networkidle' })

// ---------- Einkauf ----------
const input = page.getByPlaceholder('z.B. 2 Milch')
for (const t of ['2 Milch', '500g Mehl', 'Eier x6', 'Brot', 'Äpfel', 'Zahnpasta', 'Rahm']) {
  await input.fill(t)
  await input.press('Enter')
}
await input.fill('milch 1')
await page.getByRole('button', { name: 'Hinzufügen' }).click()
await page.waitForTimeout(200)
const milch = page.locator('li').filter({ hasText: /milch/i })
check((await milch.count()) === 1, 'Duplikat zusammengeführt')
const milchText = (await milch.textContent() ?? '').replace(/\s+/g, ' ').trim()
console.log('     Milch-Zeile:', JSON.stringify(milchText))
check(milchText === 'Milch3' || milchText === 'Milch 3', 'Menge addiert (2 + 1 = 3), Name bleibt «Milch»')
check((await page.getByText(/Oft gekauft \(/).count()) === 0, 'Nichts automatisch in «Oft gekauft»')
await page.getByRole('button', { name: 'Brot in «Oft gekauft» merken' }).click()
await page.waitForTimeout(200)
check(await page.getByText(/Oft gekauft \(1\)/).isVisible(), 'Brot per Stern gemerkt')
await page.getByRole('button', { name: /Brot – abhaken/ }).click()
await page.getByRole('button', { name: /Rahm – abhaken/ }).click()
await page.waitForTimeout(200)
check((await page.locator('li').filter({ hasText: /^(Brot|Rahm)/ }).count()) === 0, 'Abgehakt = direkt gelöscht')
check((await page.getByText(/Erledigt \(/).count()) === 0, 'Kein Erledigt-Bereich')
await page.getByRole('button', { name: 'Rückgängig' }).click()
await page.waitForTimeout(200)
check((await page.locator('li').filter({ hasText: /^Rahm/ }).count()) === 1, 'Rückgängig stellt Artikel wieder her')
// Oft gekauft: Brot gemerkt → wieder hinzufügbar
await page.getByRole('button', { name: 'Brot hinzufügen' }).click()
await page.waitForTimeout(200)
check((await page.locator('li').filter({ hasText: /^Brot/ }).count()) === 1, 'Aus «Oft gekauft» wieder hinzugefügt')
await shot('01-einkauf')

// ---------- Quittungen & Abos ----------
await page.getByRole('button', { name: 'Quittungen & Abos' }).click()
// Texterkennung erst im OCR-Abschnitt unten einschalten (Icon-Foto im Formular soll keinen OCR-Lauf auslösen)
await page.evaluate(() => localStorage.setItem('haushalt.ocr.auto', '0'))
await shot('02-belege-leer')

async function addEntry({ titel, typ, betrag, start, ende, notizen, photo }) {
  await page.getByRole('button', { name: 'Neuer Eintrag' }).click()
  await page.getByLabel('Titel *').fill(titel)
  await page.getByRole('radio', { name: typ }).click()
  await page.getByLabel('Betrag (CHF)').fill(betrag)
  const dates = page.locator('input[type=date]')
  await dates.nth(0).fill(start)
  if (ende) await dates.nth(1).fill(ende)
  if (notizen) await page.getByLabel('Notizen').fill(notizen)
  if (photo) {
    await page.locator('input[type=file][multiple]').setInputFiles(photo)
    await page.getByRole('button', { name: 'Speichern' }).waitFor()
    await page.waitForTimeout(500)
  }
  if (photo) await shot('04-formular')
  await page.getByRole('button', { name: 'Speichern' }).click()
  await page.waitForTimeout(300)
}

await addEntry({ titel: 'Netflix', typ: 'Abo/Vertrag', betrag: '17,90', start: '2026-01-10', ende: addDays(5), notizen: 'Monatlich, Kündigungsfrist 1 Monat' })
await addEntry({ titel: 'Velo-Service', typ: 'Quittung', betrag: '120.-', start: addDays(-40), ende: addDays(-4) })
await addEntry({ titel: 'Waschmaschine V-Zug', typ: 'Garantie', betrag: "1'899.00", start: '2025-03-01', ende: '2027-03-01', notizen: 'Fust Zürich, SN 12345', photo: iconPath })
await addEntry({ titel: 'Migros Wocheneinkauf', typ: 'Quittung', betrag: '84.35', start: addDays(-1) })

check(await page.getByText(/1 Frist läuft in den nächsten 14 Tagen ab/).isVisible(), 'Warnbanner 14 Tage')
check(await page.getByText(/1 Frist ist abgelaufen/).isVisible(), 'Warnbanner überfällig')
check((await page.getByText(/CHF\s1.899\.00/).count()) === 1, 'Betrag formatiert (CHF 1’899.00)')
const titles = await page.locator('ul li button span.truncate.font-semibold').allTextContents()
check(titles.join('|') === 'Velo-Service|Netflix|Waschmaschine V-Zug|Migros Wocheneinkauf', `Sortierung: ${titles.join(' | ')}`)
await shot('03-belege')

await page.getByText(/1 Frist läuft/).click()
await page.waitForTimeout(200)
check((await page.locator('ul li').count()) === 1, 'Banner filtert auf fällige Einträge')
await page.getByRole('button', { name: /Fällig \(14 Tage\)/ }).click()

await page.getByPlaceholder('Suchen in Titel, Notizen, Belegtext').fill('fust')
await page.waitForTimeout(200)
check((await page.locator('ul li').count()) === 1, 'Suche in Notizen')
await page.getByRole('button', { name: 'Suche löschen' }).click()

// Detail + Fotoviewer
await page.getByText('Waschmaschine V-Zug').first().click()
await shot('05-detail')
await page.getByRole('button', { name: 'Foto vergrössern' }).click()
await shot('06-fotoviewer')
await page.goBack() // Android-Zurück schliesst Viewer
await page.waitForTimeout(300)
check((await page.getByRole('dialog', { name: 'Foto' }).count()) === 0, 'Zurück schliesst Fotoviewer')
await page.goBack()
await page.waitForTimeout(300)
check((await page.getByRole('dialog').count()) === 0, 'Zurück schliesst Detail')

// ---------- Einstellungen ----------
await page.getByRole('button', { name: 'Einstellungen' }).click()
await page.waitForTimeout(500)
await shot('07-einstellungen')
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Backup herunterladen/ }).click()])
check(/^haushalt-backup-\d{4}-\d{2}-\d{2}\.zip$/.test(download.suggestedFilename()), `Backup-Download ${download.suggestedFilename()}`)
const zipPath = await download.path()

// Alles löschen, dann wiederherstellen
await page.getByRole('button', { name: 'Alle Daten löschen' }).click()
await page.getByRole('button', { name: 'Weiter' }).click()
await page.getByRole('button', { name: 'Endgültig löschen' }).click()
await page.waitForTimeout(400)
check(await page.getByText('0 Artikel · 0 Einträge · 0 Fotos').isVisible(), 'Alle Daten gelöscht')
await page.locator('input[type=file][accept*=zip]').setInputFiles(zipPath)
await page.getByRole('button', { name: 'Ersetzen' }).click()
await page.waitForTimeout(800)
check(await page.getByText(/7 Artikel · 4 Einträge · 1 Fotos/).isVisible(), 'Backup wiederhergestellt')
await page.getByRole('button', { name: 'Schliessen' }).click()
await page.waitForTimeout(300)
check((await page.locator('ul li').count()) === 4, 'Einträge nach Restore sichtbar')

// Service Worker aktiv?
const sw = await page.evaluate(async () => {
  const r = await navigator.serviceWorker.getRegistration()
  return r?.active?.state ?? 'keiner'
})
check(sw === 'activated', `Service Worker: ${sw}`)

// Offline-Test: Seite neu laden ohne Netz
await ctx.setOffline(true)
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForTimeout(800)
check(await page.getByText('Waschmaschine V-Zug').isVisible(), 'Offline-Reload funktioniert (Precache)')
await ctx.setOffline(false)

// ---------- Texterkennung (OCR) ----------
await page.getByRole('button', { name: 'Einstellungen' }).click()
const ocrSwitch = page.getByRole('switch', { name: 'Automatische Texterkennung' })
check((await ocrSwitch.getAttribute('aria-checked')) === 'false', 'Auto-OCR war für den Test aus')
await ocrSwitch.click()
check((await ocrSwitch.getAttribute('aria-checked')) === 'true', 'Auto-OCR eingeschaltet (Einstellung)')
await page.getByRole('button', { name: 'Schliessen' }).click()
await page.waitForTimeout(300)
const waitOcr = async () => {
  const bar = page.getByRole('progressbar')
  await bar.waitFor({ state: 'visible', timeout: 20_000 })
  const t0 = Date.now()
  await bar.waitFor({ state: 'detached', timeout: 300_000 })
  return ((Date.now() - t0) / 1000).toFixed(1)
}
await page.getByRole('button', { name: 'Neuer Eintrag' }).click()
await page.locator('input[type=file][multiple]').setInputFiles(fixture('migros'))
const firstDl = await page
  .getByText(/Sprachdaten werden geladen \(einmalig ~\d+ MB\)/)
  .waitFor({ timeout: 20_000 })
  .then(() => true, () => false)
check(firstDl, 'Hinweis «Sprachdaten werden geladen (einmalig ~X MB)» beim ersten Mal')
const firstSecs = await waitOcr()
console.log(`     OCR (erstes Mal, inkl. Laden): ${firstSecs}s`)
check((await page.getByLabel('Titel *').inputValue()) === 'Migros', `OCR Titel: ${await page.getByLabel('Titel *').inputValue()}`)
check((await page.getByLabel('Betrag (CHF)').inputValue()) === '15.33', `OCR Betrag: ${await page.getByLabel('Betrag (CHF)').inputValue()}`)
check((await page.locator('input[type=date]').nth(0).inputValue()) === '2026-12-04', `OCR Datum: ${await page.locator('input[type=date]').nth(0).inputValue()}`)
check((await page.getByText('erkannt', { exact: true }).count()) >= 3, 'Erkannte Felder markiert')
await page.getByRole('button', { name: 'Erkannter Text' }).click()
const raw = await page.getByTestId('ocr-text').textContent()
check(/TOTAL/i.test(raw ?? ''), 'Rohtext sichtbar')
console.log('     Rohtext Migros:\n' + (raw ?? '').split('\n').map((l) => '       | ' + l).join('\n'))
await page.getByRole('button', { name: 'Erkannter Text' }).scrollIntoViewIfNeeded()
await page.locator('[role=dialog] .overflow-y-auto, [role=dialog] [class*=overflow-y]').first().evaluate((el) => (el.scrollTop = 0)).catch(() => {})
await shot('08-ocr')
// Benutzer-Eingaben werden nicht überschrieben
await page.getByLabel('Titel *').fill('Wocheneinkauf')
await page.getByRole('button', { name: 'Text erneut erkennen' }).click()
await waitOcr()
check((await page.getByLabel('Titel *').inputValue()) === 'Wocheneinkauf', 'Erneute Erkennung überschreibt Eingaben nicht')
await page.getByRole('button', { name: 'Speichern' }).click()
await page.waitForTimeout(400)
await page.getByPlaceholder('Suchen in Titel, Notizen, Belegtext').fill('maestro')
await page.waitForTimeout(200)
check((await page.locator('ul li').count()) === 1, 'Suche findet Text aus dem Beleg (ocrText)')
await page.getByRole('button', { name: 'Suche löschen' }).click()
const ocrFiles = [...new Set(ocrRequests)].map((p) => p.replace(/^.*\/ocr\//, ''))
console.log('     OCR-Dateien geladen:', ocrFiles.join(', '))
const cached = await page.evaluate(async () => (await (await caches.open('ocr-assets')).keys()).map((r) => new URL(r.url).pathname.replace(/^.*\/ocr\//, '')))
console.log('     im Cache ocr-assets:', cached.join(', '))
check(cached.some((c) => c.endsWith('deu.traineddata.gz')) && cached.some((c) => c.includes('/core/')), 'OCR-Dateien im Offline-Cache')

// Offline: neu laden (Worker weg) und erneut erkennen – nur aus dem Cache
await ctx.setOffline(true)
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForTimeout(800)
await page.getByRole('button', { name: 'Neuer Eintrag' }).click()
await page.locator('input[type=file][multiple]').setInputFiles(fixture('digitec'))
const offSecs = await waitOcr()
console.log(`     OCR offline: ${offSecs}s`)
check((await page.getByLabel('Titel *').inputValue()) === 'Digitec Galaxus', `Offline-OCR Titel: ${await page.getByLabel('Titel *').inputValue()}`)
check((await page.getByLabel('Betrag (CHF)').inputValue()) === '379.00', `Offline-OCR Betrag: ${await page.getByLabel('Betrag (CHF)').inputValue()}`)
check((await page.getByRole('radio', { name: 'Garantie' }).getAttribute('aria-checked')) === 'true', 'Offline-OCR Typ Garantie')
const dOff = page.locator('input[type=date]')
check((await dOff.nth(0).inputValue()) === '2026-11-15' && (await dOff.nth(1).inputValue()) === '2028-11-15', `Offline-OCR Daten: ${await dOff.nth(0).inputValue()} / ${await dOff.nth(1).inputValue()}`)
await page.getByRole('button', { name: 'Schliessen' }).first().click().catch(() => page.goBack())
await page.waitForTimeout(300)
await ctx.setOffline(false)

// Einstellung aus → kein Auto-Start, stattdessen Knopf «Text erkennen»
await page.getByRole('button', { name: 'Einstellungen' }).click()
await page.getByRole('switch', { name: 'Automatische Texterkennung' }).click()
check((await page.getByRole('switch', { name: 'Automatische Texterkennung' }).getAttribute('aria-checked')) === 'false', 'Auto-OCR ausgeschaltet')
await page.getByRole('button', { name: 'Schliessen' }).click()
await page.waitForTimeout(300)
await page.getByRole('button', { name: 'Neuer Eintrag' }).click()
await page.locator('input[type=file][multiple]').setInputFiles(fixture('coop'))
await page.waitForTimeout(1500)
check((await page.getByRole('progressbar').count()) === 0, 'Kein automatischer OCR-Start')
check(await page.getByRole('button', { name: 'Text erkennen', exact: true }).isVisible(), 'Knopf «Text erkennen» sichtbar')
await page.getByRole('button', { name: 'Text erkennen', exact: true }).click()
await waitOcr()
check((await page.getByLabel('Betrag (CHF)').inputValue()) === '1029.55', `Manuelle OCR Coop Betrag: ${await page.getByLabel('Betrag (CHF)').inputValue()}`)
check((await page.getByLabel('Titel *').inputValue()) === 'Coop', `Manuelle OCR Coop Titel: ${await page.getByLabel('Titel *').inputValue()}`)

check(external.length === 0, `Keine Requests an fremde Hosts${external.length ? ': ' + external.slice(0, 5).join(', ') : ''}`)

await browser.close()
if (errors.length) {
  console.error('Browser-Fehler:\n' + errors.join('\n'))
  process.exit(1)
}
console.log('Smoke-Test bestanden')
