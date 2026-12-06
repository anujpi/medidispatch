import { useCallback, useEffect, useRef, useState } from 'react'

/** What is being hovered: a unit, a hospital or clinic, or a case, and where on the screen it is. */
export interface HoverTarget {
  kind: 'unit' | 'facility' | 'case'
  id: string
  anchor: Anchor
}

/** A spot on the screen (viewport pixels): the card sits above it, or below when there is no room. */
export interface Anchor {
  x: number
  top: number
  bottom: number
}

// how long the card waits before going, so the mouse can travel from the marker onto the card (to press Call)
const HIDE_AFTER_MS = 200

/** @return the anchor for an element: the middle of its top and bottom edges */
export function anchorOf(element: Element): Anchor {
  const r = element.getBoundingClientRect()
  return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom }
}

/**
 * Which hover card is showing. show() replaces it at once; hide() waits a moment so the mouse can move onto the
 * card, and keep() (the card's own mouse-enter) cancels that wait.
 *
 * Scrolling closes the card: it is pinned to where the marker was on the screen, so after a scroll it would point
 * at nothing.
 */
export function useHoverCard() {
  const [target, setTarget] = useState<HoverTarget | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = useCallback((t: HoverTarget) => {
    window.clearTimeout(timer.current)
    setTarget(t)
  }, [])
  /**
   * @param id when given, hide only that one's card (a marker that was removed must not close another's card)
   */
  const hide = useCallback((id?: string) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setTarget((now) => (id !== undefined && now !== null && now.id !== id ? now : null))
    }, HIDE_AFTER_MS)
  }, [])
  const keep = useCallback(() => {
    window.clearTimeout(timer.current)
  }, [])

  useEffect(() => {
    if (target === null) {
      return
    }
    const close = () => {
      window.clearTimeout(timer.current)
      setTarget(null)
    }
    window.addEventListener('scroll', close, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', close, { capture: true })
  }, [target])

  return { target, show, hide, keep }
}
