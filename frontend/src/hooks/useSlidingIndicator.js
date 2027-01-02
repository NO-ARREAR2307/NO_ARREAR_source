import { useLayoutEffect, useRef } from 'react'

/**
 * Moves a highlight behind the `.is-active` item of a list.
 * Runs after every render, so route, hash and role changes are all picked up.
 */
function useSlidingIndicator() {
  const listRef = useRef(null)
  const indicatorRef = useRef(null)
  const revealedRef = useRef(null)

  useLayoutEffect(() => {
    const list = listRef.current
    const indicator = indicatorRef.current
    if (!list || !indicator) return undefined

    const place = () => {
      const active = list.querySelector('.is-active')
      if (!active || !active.offsetWidth) {
        indicator.style.opacity = '0'
        return
      }
      const first = indicator.style.opacity !== '1'
      if (first) indicator.style.transition = 'none' // appear in place, slide only between items
      const box = active.getBoundingClientRect()
      const base = list.getBoundingClientRect()
      indicator.style.width = `${box.width}px`
      indicator.style.height = `${box.height}px`
      indicator.style.transform = `translate3d(${box.left - base.left + list.scrollLeft}px, ${box.top - base.top + list.scrollTop}px, 0)`
      indicator.style.opacity = '1'
      if (first) {
        indicator.getBoundingClientRect()
        indicator.style.transition = ''
      }
    }

    place()
    // Keep the active item visible when the list scrolls sideways (never scrolls the page).
    const active = list.querySelector('.is-active')
    if (active && active !== revealedRef.current && list.scrollWidth > list.clientWidth) {
      const still = !revealedRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const offset = active.getBoundingClientRect().left - list.getBoundingClientRect().left
      list.scrollTo({ left: list.scrollLeft + offset - (list.clientWidth - active.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' })
    }

    revealedRef.current = active

    const observer = new ResizeObserver(place)
    observer.observe(list)
    list.querySelectorAll('a').forEach((item) => observer.observe(item))
    return () => observer.disconnect()
  })

  return [listRef, indicatorRef]
}

export default useSlidingIndicator
