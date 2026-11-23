import { useContext, useEffect } from 'react'
import { PreferencesContext } from '../features/settings/preferencesContext'
import { playUiSound, setUiSoundsEnabled, setUiSoundsVolume } from './uiSounds'

const SCROLL_GESTURE_IDLE_MS = 700

export function ButtonSoundEffects(): null {
  const preferences = useContext(PreferencesContext)
  const loaded = preferences?.loaded ?? true
  const soundsEnabled = preferences?.preferences.uiSoundsEnabled
  const soundsVolume = preferences?.preferences.uiSoundsVolume

  useEffect(() => {
    if (!loaded) return

    if (soundsEnabled !== undefined) setUiSoundsEnabled(soundsEnabled)
    if (soundsVolume !== undefined) setUiSoundsVolume(soundsVolume)

    const attentionObserver = new MutationObserver((mutations) => {
      const alerts = new Set<Element>()
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element)) {
            const alert = node.parentElement?.closest('[role="alert"], .setting-feedback.error')
            if (alert && !alert.closest('[data-attention="true"]')) alerts.add(alert)
            continue
          }
          if (
            node.matches('[role="alert"], .setting-feedback.error') &&
            !node.closest('[data-attention="true"]')
          ) alerts.add(node)
          node
            .querySelectorAll('[role="alert"], .setting-feedback.error')
            .forEach((alert) => {
              if (!alert.closest('[data-attention="true"]')) alerts.add(alert)
            })
        }
      }
      if (alerts.size) playUiSound('attention')
    })
    attentionObserver.observe(document.body, { childList: true, subtree: true })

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

      // Buttons whose action plays a dedicated sound after it succeeds should
      // not also get the generic click sound here.
      if (button.dataset.sound === 'dedicated') return

      if (
        button.getAttribute('role') === 'option' &&
        button.closest('[role="listbox"][aria-multiselectable="true"]')
      ) {
        playUiSound(button.getAttribute('aria-selected') === 'true' ? 'checkboxOff' : 'checkboxOn')
        return
      }

      if (button.getAttribute('role') === 'checkbox' || button.getAttribute('role') === 'switch') {
        playUiSound(button.getAttribute('aria-checked') === 'true' ? 'checkboxOff' : 'checkboxOn')
        return
      }

      const sound = button.dataset.sound
      if (sound === 'delete') {
        playUiSound('deleteButton')
        return
      }
      if (sound === 'back' || sound === 'cancel') {
        playUiSound('backOrCancelButton')
        return
      }
      if (sound === 'confirm') {
        playUiSound('confirmButton')
        return
      }
      const label = `${button.textContent ?? ''} ${button.getAttribute('aria-label') ?? ''} ${button.title}`
      if (/\b(voltar|cancelar|retornar|fechar|dispensar)\b/i.test(label))
        playUiSound('backOrCancelButton')
      else playUiSound('genericButton')
    }

    function playHoverSound(event: PointerEvent): void {
      if (event.pointerType === 'touch' || !(event.target instanceof Element)) return
      const interactive = event.target.closest('[data-hover-sound]')
      if (
        !interactive ||
        interactive.matches(':disabled') ||
        interactive.getAttribute('aria-disabled') === 'true' ||
        (event.relatedTarget instanceof Node && interactive.contains(event.relatedTarget))
      ) {
        return
      }
      playUiSound('hover')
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
      if (canScroll(lastTouchPosition.target, deltaX, deltaY))
        playContinuousScrollSound()
      lastTouchPosition = { x: touch.clientX, y: touch.clientY, target: lastTouchPosition.target }
    }

    function endTouch(): void {
      lastTouchPosition = null
    }

    document.addEventListener('click', playButtonSound, true)
    document.addEventListener('pointerover', playHoverSound, true)
    document.addEventListener('wheel', handleWheel, { capture: true, passive: true })
    document.addEventListener('touchstart', handleTouchStart, { capture: true, passive: true })
    document.addEventListener('touchmove', handleTouchMove, { capture: true, passive: true })
    document.addEventListener('touchend', endTouch, true)
    document.addEventListener('touchcancel', endTouch, true)
    return () => {
      document.removeEventListener('click', playButtonSound, true)
      document.removeEventListener('pointerover', playHoverSound, true)
      document.removeEventListener('wheel', handleWheel, true)
      document.removeEventListener('touchstart', handleTouchStart, true)
      document.removeEventListener('touchmove', handleTouchMove, true)
      document.removeEventListener('touchend', endTouch, true)
      document.removeEventListener('touchcancel', endTouch, true)
      attentionObserver.disconnect()
      if (gestureResetTimeout !== undefined) window.clearTimeout(gestureResetTimeout)
    }
  }, [loaded, preferences !== null, soundsEnabled, soundsVolume])

  return null
}
