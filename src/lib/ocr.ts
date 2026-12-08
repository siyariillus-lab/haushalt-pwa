/**
 * Texterkennung (OCR) komplett auf dem Gerät mit Tesseract.js.
 * - tesseract.js wird erst bei Bedarf geladen (eigener Chunk).
 * - Worker, WASM-Core und Sprachdaten kommen ausschliesslich vom eigenen Server (BASE_URL/ocr/…),
 *   der Service Worker speichert sie nach der ersten Nutzung (Cache «ocr-assets») → danach offline.
 * - Ein Worker bleibt für die Sitzung erhalten und wird nach 60 s Leerlauf beendet (Speicher auf dem Handy).
 */
import { createWorker, OEM, type Worker as TessWorker } from 'tesseract.js'
import { OCR_CACHE, OCR_PATHS } from './ocrSettings'

// Dieses Modul wird nur per import() geladen → tesseract.js + Parser landen in einem eigenen Chunk
export { addMonthsISO, parseReceipt } from './receipt'

const OCR_LANGS = 'deu+eng'
const IDLE_MS = 60_000
const MAX_SIDE = 1800

export type OcrPhase = 'laden' | 'sprachdaten' | 'erkennen'
export interface OcrProgress {
  phase: OcrPhase
  /** 0..1 */
  progress: number
}

export class OcrCancelled extends Error {
  constructor() {
    super('Abgebrochen')
    this.name = 'OcrCancelled'
  }
}

// ---------- Erst-Download? ----------

/** true, wenn die Sprachdaten noch nicht im Offline-Cache liegen (→ einmaliger Download nötig). */
export async function needsLanguageDownload(): Promise<boolean> {
  try {
    if (!('caches' in window)) return true
    const cache = await caches.open(OCR_CACHE)
    for (const l of OCR_LANGS.split('+')) {
      if (!(await cache.match(new URL(`${OCR_PATHS.langPath}/${l}.traineddata.gz`, location.href).href))) return true
    }
    return false
  } catch {
    return true
  }
}

// ---------- Vorverarbeitung ----------

async function decodeFull(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch {
      /* Fallback */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Längere Seite → ~1800 px, Graustufen und Kontrast strecken (1 %/99 %-Perzentil). */
export async function preprocessForOcr(file: Blob): Promise<HTMLCanvasElement> {
  const img = await decodeFull(file)
  try {
    const scale = Math.min(MAX_SIDE / Math.max(img.width, img.height), 2)
    const w = Math.max(1, Math.round(img.width * scale))
    const h = Math.max(1, Math.round(img.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Canvas nicht verfügbar')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img.source, 0, 0, w, h)
    const data = ctx.getImageData(0, 0, w, h)
    const px = data.data
    const hist = new Uint32Array(256)
    for (let i = 0; i < px.length; i += 4) {
      const g = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8
      px[i] = g
      hist[g]++
    }
    const n = w * h
    let lo = 0
    let hi = 255
    for (let acc = 0; lo < 255 && (acc += hist[lo]) < n * 0.01; ) lo++
    for (let acc = 0; hi > 0 && (acc += hist[hi]) < n * 0.01; ) hi--
    if (hi - lo < 32) {
      lo = 0
      hi = 255
    }
    const lut = new Uint8ClampedArray(256)
    for (let v = 0; v < 256; v++) {
      const t = (v - lo) / (hi - lo)
      // leichte S-Kurve für mehr Kontrast
      lut[v] = Math.round(255 * Math.min(1, Math.max(0, t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t))))
    }
    for (let i = 0; i < px.length; i += 4) {
      const g = lut[px[i]]
      px[i] = px[i + 1] = px[i + 2] = g
      px[i + 3] = 255
    }
    ctx.putImageData(data, 0, 0)
    return canvas
  } finally {
    img.close()
  }
}

// ---------- Worker ----------

let workerPromise: Promise<TessWorker> | null = null
let idleTimer: ReturnType<typeof setTimeout> | undefined
let listener: ((p: OcrProgress) => void) | null = null

function phaseOf(status: string): OcrPhase {
  if (status.includes('recogniz')) return 'erkennen'
  if (status.includes('traineddata') || status.includes('language')) return 'sprachdaten'
  return 'laden'
}

async function getWorker(): Promise<TessWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const w = await createWorker(OCR_LANGS, OEM.LSTM_ONLY, {
        ...OCR_PATHS,
        gzip: true,
        // Worker direkt (nicht als Blob-URL) starten, damit seine Requests über den Service Worker laufen
        workerBlobURL: false,
        // Sprachdaten nicht zusätzlich in IndexedDB ablegen – der Service-Worker-Cache genügt
        cacheMethod: 'none',
        logger: (m: { status: string; progress: number }) => listener?.({ phase: phaseOf(m.status), progress: m.progress ?? 0 }),
        errorHandler: () => {},
      })
      // Feste Auflösung: spart die Schätzung (und deren Konsolen-Meldung) und stabilisiert die Erkennung
      await w.setParameters({ user_defined_dpi: '300', preserve_interword_spaces: '1' })
      return w
    })()
    workerPromise.catch(() => {
      workerPromise = null
    })
  }
  return workerPromise
}

/** Beendet den Worker sofort (Abbrechen oder Leerlauf). */
export async function terminateOcr(): Promise<void> {
  clearTimeout(idleTimer)
  const p = workerPromise
  workerPromise = null
  listener = null
  if (p) {
    try {
      await (await p).terminate()
    } catch {
      /* egal */
    }
  }
}

let running: { cancel: () => void } | null = null

/**
 * Erkennt Text auf einem Foto. Wirft OcrCancelled, wenn `signal` abbricht.
 * Es läuft immer nur eine Erkennung gleichzeitig (eine neue bricht die alte ab).
 */
export async function recognizeImage(file: Blob, opts: { onProgress?: (p: OcrProgress) => void; signal?: AbortSignal } = {}): Promise<string> {
  running?.cancel()
  clearTimeout(idleTimer)
  let cancelled = false
  let rejectCancel: (e: Error) => void = () => {}
  const cancelPromise = new Promise<never>((_, rej) => (rejectCancel = rej))
  const cancel = () => {
    if (cancelled) return
    cancelled = true
    // Tesseract kann eine laufende Erkennung nicht unterbrechen → Worker beenden
    void terminateOcr()
    rejectCancel(new OcrCancelled())
  }
  const me = { cancel }
  running = me
  if (opts.signal?.aborted) cancel()
  opts.signal?.addEventListener('abort', cancel, { once: true })
  try {
    listener = opts.onProgress ?? null
    opts.onProgress?.({ phase: 'laden', progress: 0 })
    const work = (async () => {
      const canvas = await preprocessForOcr(file)
      if (cancelled) throw new OcrCancelled()
      const worker = await getWorker()
      if (cancelled) throw new OcrCancelled()
      listener = opts.onProgress ?? null
      const { data } = await worker.recognize(canvas, { rotateAuto: true })
      canvas.width = canvas.height = 0
      return data.text ?? ''
    })()
    work.catch(() => {})
    return await Promise.race([work, cancelPromise])
  } finally {
    opts.signal?.removeEventListener('abort', cancel)
    if (running === me) {
      running = null
      listener = null
      idleTimer = setTimeout(() => void terminateOcr(), IDLE_MS)
    }
  }
}
