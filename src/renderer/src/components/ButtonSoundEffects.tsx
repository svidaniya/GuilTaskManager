import { useEffect } from 'react'
import { usePreferences } from '../features/settings/preferencesContext'
import { playUiSound, setUiSoundsEnabled } from './uiSounds'

const SCROLL_GESTURE_IDLE_MS = 700

let welcomeSoundStarted = false

export function ButtonSoundEffects(): null {
  const { loaded, preferences } = usePreferences()

  useEffect(() => {
    if (!loaded) return

    setUiSoundsEnabled(preferences.uiSoundsEnabled)
    if (!welcomeSoundStarted) {
      welcomeSoundStarted = true
      if (preferences.uiSoundsEnabled) playUiSound('welcome')
    }

    if (!preferences.uiSoundsEnabled) return

    let continuousGestureActive = false
    let gestureResetTimeout: number | undefined
    let lastTouchPosition: { x: number; y: number; target: Element } | null = null

    function canScroll(target: EventTarget | null, deltaX: number, deltaY: number): boolean {
      if (!(target instanceof Element)) return false

      const ancestors: Element[] = []
      for (let element: Element | null = target; element; element = element.parentElement)
        ancestors.push(element)

      const rootScroller = document.scrollingElement
      if (rootScroller && !ancestors.includes(rootScroller)) ancestors.push(rootScroller)

      return ancestors.some((element) => {
        const style = window.getComputedStyle(element)
        const isRootScroller = element === rootScroller
        const canScrollX =
          isRootScroller || ['auto', 'scroll', 'overlay'].includes(style.overflowX)
        const canScrollY =
          isRootScroller || ['auto', 'scroll', 'overlay'].includes(style.overflowY)
        const maxScrollLeft = element.scrollWidth - element.clientWidth
        const maxScrollTop = element.scrollHeight - element.clientHeight

        return (
          (canScrollX &&
            ((deltaX > 0 && element.scrollLeft < maxScrollLeft) ||
              (deltaX < 0 && element.scrollLeft > 0))) ||
          (canScrollY &&
            ((deltaY > 0 && element.scrollTop < maxScrollTop) ||
              (deltaY < 0 && element.scrollTop > 0)))
        )
      })
    }

    function playButtonSound(event: MouseEvent): void {
      if (!(event.target instanceof Element)) return
      const button = event.target.closest('button')
      if (!button || button.disabled) return

      playUiSound(button.dataset.sound === 'confirm' ? 'confirmButton' : 'genericButton')
    }

    function playContinuousScrollSound(): void {
      if (!continuousGestureActive) {
        continuousGestureActive = true
        playUiSound('scroll')
      }

      if (gestureResetTimeout !== undefined) window.clearTimeout(gestureResetTimeout)
      gestureResetTimeout = window.setTimeout(() => {
        continuousGestureActive = false
        gestureResetTimeout = undefined
      }, SCROLL_GESTURE_IDLE_MS)
    }

    function handleWheel(event: WheelEvent): void {
      if (!canScroll(event.target, event.deltaX, event.deltaY)) return

      const delta = Math.abs(event.deltaY)
      const discretePixelWheel =
        event.deltaMode === WheelEvent.DOM_DELTA_PIXEL &&
        delta >= 100 &&
        (delta % 100 === 0 || delta % 120 === 0)

      if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || discretePixelWheel) {
        playUiSound('scroll')
        return
      }

      playContinuousScrollSound()
    }

    function handleTouchStart(event: TouchEvent): void {
      const touch = event.touches[0]
      if (!touch || !(event.target instanceof Element)) {
        lastTouchPosition = null
        return
      }

      lastTouchPosition = { x: touch.clientX, y: touch.clientY, target: event.target }
    }

    function handleTouchMove(event: TouchEvent): void {
      const touch = event.touches[0]
      if (!touch || !lastTouchPosition) return

      const deltaX = lastTouchPosition.x - touch.clientX
      const deltaY = lastTouchPosition.y - touch.clientY
      if (canScroll(lastTouchPosition.target, deltaX, deltaY)) playContinuousScrollSound()
      lastTouchPosition = { x: touch.clientX, y: touch.clientY, target: lastTouchPosition.target }
    }

    function endTouch(): void {
      lastTouchPosition = null
    }

    document.addEventListener('click', playButtonSound, true)
    document.addEventListener('wheel', handleWheel, { capture: true, passive: true })
    document.addEventListener('touchstart', handleTouchStart, { capture: true, passive: true })
    document.addEventListener('touchmove', handleTouchMove, { capture: true, passive: true })
    document.addEventListener('touchend', endTouch, true)
    document.addEventListener('touchcancel', endTouch, true)
    return () => {
      document.removeEventListener('click', playButtonSound, true)
      document.removeEventListener('wheel', handleWheel, true)
      document.removeEventListener('touchstart', handleTouchStart, true)
      document.removeEventListener('touchmove', handleTouchMove, true)
      document.removeEventListener('touchend', endTouch, true)
      document.removeEventListener('touchcancel', endTouch, true)
      if (gestureResetTimeout !== undefined) window.clearTimeout(gestureResetTimeout)
    }
  }, [loaded, preferences.uiSoundsEnabled])

  return null
}
