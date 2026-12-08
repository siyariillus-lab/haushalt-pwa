// Kleine, synchron nutzbare OCR-Konstanten/Einstellungen (ohne tesseract.js → bleibt im Haupt-Bundle klein)
const BASE = import.meta.env.BASE_URL
export const OCR_PATHS = {
  workerPath: `${BASE}ocr/tesseract-${__TESSERACT_VERSION__}/worker.min.js`,
  corePath: `${BASE}ocr/tesseract-${__TESSERACT_VERSION__}/core`,
  langPath: `${BASE}ocr/lang/4.0.0_best_int`,
}
/** Ungefähre einmalige Downloadgrösse (gzip): WASM-Core ~1.5 MB + Sprachdaten deu/eng ~4.3 MB */
export const OCR_DOWNLOAD_MB = 6
export const OCR_CACHE = 'ocr-assets'

const SETTING_KEY = 'haushalt.ocr.auto'
export function getAutoOcr(): boolean {
  try {
    return localStorage.getItem(SETTING_KEY) !== '0'
  } catch {
    return true
  }
}
export function setAutoOcr(on: boolean) {
  try {
    localStorage.setItem(SETTING_KEY, on ? '1' : '0')
  } catch {
    /* privat-Modus */
  }
}
