import { useEffect, useRef } from 'react'

/**
 * Android-Zurück-Taste/-Geste schliesst das oberste offene Overlay (Sheet, Viewer, Dialog)
 * statt die App zu verlassen. Jedes offene Overlay legt einen History-Eintrag an.
 */
type Entry = { close: () => void; popped: boolean }
const stack: Entry[] = []
let ignorePops = 0

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignorePops > 0) {
      ignorePops--
      return
    }
    const top = stack.pop()
    if (top) {
      top.popped = true
      top.close()
    }
  })
}

export function useBackClose(open: boolean, onClose: () => void) {
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    if (!open) return
    const entry: Entry = { close: () => ref.current(), popped: false }
    stack.push(entry)
    history.pushState({ overlay: stack.length }, '')
    return () => {
      if (entry.popped) return
      const i = stack.lastIndexOf(entry)
      if (i >= 0) stack.splice(i, 1)
      ignorePops++
      history.back()
    }
  }, [open])
}
