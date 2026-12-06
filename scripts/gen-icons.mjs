// Erzeugt alle App-Icons aus einem SVG. Ausführen: npm run icons
import { Resvg } from '@resvg/resvg-js'
import { writeFileSync } from 'node:fs'

const out = new URL('../public/', import.meta.url)

// Haus mit Häkchen. `pad` = Sicherheitszone (maskable braucht ~20%).
function svg({ rounded, pad }) {
  const s = 512
  const inner = s - pad * 2
  const k = inner / 512
  const bg = rounded
    ? `<rect width="${s}" height="${s}" rx="112" fill="#0b0f14"/>`
    : `<rect width="${s}" height="${s}" fill="#0b0f14"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#34d399"/>
      <stop offset="1" stop-color="#0ea5e9"/>
    </linearGradient>
  </defs>
  ${bg}
  <g transform="translate(${pad} ${pad}) scale(${k})">
    <path d="M256 70 L452 236 a22 22 0 0 1 -14 39 H412 V418 a24 24 0 0 1 -24 24 H124 a24 24 0 0 1 -24 -24 V275 H74 a22 22 0 0 1 -14 -39 Z" fill="url(#g)"/>
    <path d="M178 300 L236 356 L340 246" fill="none" stroke="#0b0f14" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>`
}

function png(svgStr, size) {
  return new Resvg(svgStr, { fitTo: { mode: 'width', value: size } }).render().asPng()
}

function ico(pngBuf, size) {
  const h = Buffer.alloc(22)
  h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4)
  h.writeUInt8(size, 6); h.writeUInt8(size, 7); h.writeUInt8(0, 8); h.writeUInt8(0, 9)
  h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12)
  h.writeUInt32LE(pngBuf.length, 14); h.writeUInt32LE(22, 18)
  return Buffer.concat([h, pngBuf])
}

const any = svg({ rounded: true, pad: 40 })
const full = svg({ rounded: false, pad: 40 })
const maskable = svg({ rounded: false, pad: 104 })

writeFileSync(new URL('favicon.svg', out), any)
writeFileSync(new URL('pwa-192x192.png', out), png(any, 192))
writeFileSync(new URL('pwa-512x512.png', out), png(any, 512))
writeFileSync(new URL('maskable-512x512.png', out), png(maskable, 512))
writeFileSync(new URL('apple-touch-icon.png', out), png(full, 180))
const fav32 = png(any, 32)
writeFileSync(new URL('favicon-32.png', out), fav32)
writeFileSync(new URL('favicon.ico', out), ico(fav32, 32))
console.log('Icons erzeugt in public/')
