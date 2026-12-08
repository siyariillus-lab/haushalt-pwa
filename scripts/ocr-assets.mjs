// Kopiert die Tesseract-Dateien (Worker + WASM-Core) aus node_modules nach public/ocr/,
// damit die Texterkennung ohne CDN funktioniert. Läuft automatisch vor dev/build (predev/prebuild).
// Die Sprachdaten (deu/eng, 4.0.0_best_int, gzip) liegen im Repo unter public/ocr/lang/ und werden hier nur geprüft.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('..', import.meta.url))
const ocrDir = join(root, 'public', 'ocr')

const tessPkg = require.resolve('tesseract.js/package.json')
const corePkg = require.resolve('tesseract.js-core/package.json', { paths: [dirname(tessPkg)] })
const version = JSON.parse(readFileSync(tessPkg, 'utf8')).version

// Versionierter Ordner → bei einem Tesseract-Update greift der CacheFirst-Cache nicht auf alte Dateien zu
const target = join(ocrDir, `tesseract-${version}`)

// Alte Versionen aufräumen
if (existsSync(ocrDir)) {
  for (const d of readdirSync(ocrDir)) if (d.startsWith('tesseract-') && d !== `tesseract-${version}`) rmSync(join(ocrDir, d), { recursive: true })
}
mkdirSync(join(target, 'core'), { recursive: true })

copyFileSync(join(dirname(tessPkg), 'dist', 'worker.min.js'), join(target, 'worker.min.js'))
// Nur die LSTM-Varianten (wir nutzen OEM 1 = LSTM_ONLY); der Worker wählt je nach Gerät SIMD/RelaxedSIMD/Basis
const cores = ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']
for (const f of cores) copyFileSync(join(dirname(corePkg), f), join(target, 'core', f))

// Sprachdaten prüfen (aus @tesseract.js-data/{deu,eng}@1.0.0, Ordner 4.0.0_best_int)
const LANG = {
  'deu.traineddata.gz': '306c4280d0cbed46fbff727486bd43b92730181bae80f56941a091f363bdf28b',
  'eng.traineddata.gz': '45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91',
}
for (const [f, sha] of Object.entries(LANG)) {
  const p = join(ocrDir, 'lang', '4.0.0_best_int', f)
  if (!existsSync(p)) throw new Error(`OCR-Sprachdatei fehlt: ${p}`)
  const got = createHash('sha256').update(readFileSync(p)).digest('hex')
  if (got !== sha) throw new Error(`OCR-Sprachdatei ${f} hat falsche Prüfsumme (${got})`)
}

console.log(`ocr-assets: tesseract.js ${version} → public/ocr/tesseract-${version}/ (Worker + ${cores.length} Cores), Sprachdaten ok`)
