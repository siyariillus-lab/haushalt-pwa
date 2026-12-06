import { useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { TransformComponent, TransformWrapper } from 'react-zoom-pan-pinch'
import { useBackClose } from '../lib/back'
import { useObjectUrl } from './useObjectUrl'

export function PhotoViewer({ blobs, startIndex, onClose }: { blobs: Blob[]; startIndex: number; onClose: () => void }) {
  const [index, setIndex] = useState(Math.min(startIndex, blobs.length - 1))
  useBackClose(true, onClose)
  const url = useObjectUrl(blobs[index])
  const many = blobs.length > 1

  return createPortal(
    <div className="anim-fade-in fixed inset-0 z-[90] bg-black" role="dialog" aria-modal="true" aria-label="Foto">
      <TransformWrapper
        key={index}
        minScale={1}
        maxScale={8}
        centerOnInit
        doubleClick={{ mode: 'toggle', step: 2.5 }}
        wheel={{ step: 0.2 }}
        pinch={{ step: 5 }}
      >
        <TransformComponent wrapperStyle={{ width: '100vw', height: '100dvh' }} contentStyle={{ width: '100vw', height: '100dvh' }}>
          {url && <img src={url} alt="" className="h-dvh w-screen object-contain" draggable={false} />}
        </TransformComponent>
      </TransformWrapper>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-3 pt-safe">
        <span className="pointer-events-none ml-2 rounded-full bg-black/60 px-3 py-1 text-sm text-white/80">
          {many ? `${index + 1} / ${blobs.length}` : 'Doppeltippen zum Zoomen'}
        </span>
        <button
          aria-label="Schliessen"
          onClick={onClose}
          className="pointer-events-auto mt-2 grid size-16 place-items-center rounded-full bg-black/70 text-white ring-1 ring-white/20 active:bg-white/20"
        >
          <X className="size-8" />
        </button>
      </div>

      {many && (
        <div className="pointer-events-none absolute inset-x-0 flex justify-between px-3" style={{ bottom: 'calc(var(--sab) + 20px)' }}>
          <button
            aria-label="Vorheriges Foto"
            disabled={index === 0}
            onClick={() => setIndex((i) => i - 1)}
            className="pointer-events-auto grid size-16 place-items-center rounded-full bg-black/70 text-white ring-1 ring-white/20 disabled:opacity-30"
          >
            <ChevronLeft className="size-8" />
          </button>
          <button
            aria-label="Nächstes Foto"
            disabled={index === blobs.length - 1}
            onClick={() => setIndex((i) => i + 1)}
            className="pointer-events-auto grid size-16 place-items-center rounded-full bg-black/70 text-white ring-1 ring-white/20 disabled:opacity-30"
          >
            <ChevronRight className="size-8" />
          </button>
        </div>
      )}
    </div>,
    document.body,
  )
}
