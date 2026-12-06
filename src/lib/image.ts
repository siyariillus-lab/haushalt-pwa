export const MAX_WIDTH = 1200
export const JPEG_QUALITY = 0.75

export interface CompressedImage {
  blob: Blob
  width: number
  height: number
}

/** Zielgrösse: max. Breite, Seitenverhältnis bleibt, nie hochskalieren. */
export function targetSize(w: number, h: number, maxWidth = MAX_WIDTH): { width: number; height: number } {
  if (w <= maxWidth) return { width: w, height: h }
  return { width: maxWidth, height: Math.round((h * maxWidth) / w) }
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch {
      // Fallback unten
    }
  }
  // Fallback: <img> – moderne Browser wenden EXIF-Orientierung per CSS image-orientation:from-image (Default) an
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Komprimiert ein Foto zu JPEG (max. 1200px breit, Qualität 0.75). */
export async function compressImage(file: Blob): Promise<CompressedImage> {
  const img = await decode(file)
  try {
    const { width, height } = targetSize(img.width, img.height)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas nicht verfügbar')
    ctx.fillStyle = '#fff' // transparente PNGs bekommen weissen Hintergrund
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img.source, 0, 0, width, height)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Bild konnte nicht komprimiert werden'))), 'image/jpeg', JPEG_QUALITY),
    )
    canvas.width = canvas.height = 0
    return { blob, width, height }
  } finally {
    img.close()
  }
}
