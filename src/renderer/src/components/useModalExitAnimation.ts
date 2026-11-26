import { useLayoutEffect, type RefObject } from 'react'

/** Keep an inert visual snapshot while the actual dialog unmounts and restores focus. */
export function useModalExitAnimation(ref: RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const backdrop = ref.current
    if (!backdrop) return

    return () => {
      if (
        document.documentElement.dataset.reduceMotion === 'true' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return

      const snapshot = backdrop.cloneNode(true) as HTMLDivElement
      // Layout cleanup also runs during StrictMode's setup check. Only animate actual removal.
      queueMicrotask(() => {
        if (backdrop.isConnected) return
        snapshot.inert = true
        snapshot.setAttribute('aria-hidden', 'true')
        snapshot.style.animation = 'none'
        snapshot.style.pointerEvents = 'none'
        snapshot.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'))
        const panel = snapshot.querySelector<HTMLElement>('.profile-modal, .task-dialog')
        if (panel) panel.style.animation = 'none'
        document.body.append(snapshot)

        const fade = snapshot.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 180,
          easing: 'ease-in',
          fill: 'forwards'
        })
        const shrink = panel?.animate(
          [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(8px) scale(0.98)' }],
          { duration: 180, easing: 'ease-in', fill: 'forwards' }
        )
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
        const remove = (): void => {
          window.clearTimeout(cleanupTimer)
          snapshot.remove()
          fade.cancel()
          shrink?.cancel()
          reducedMotion.removeEventListener('change', remove)
        }
        // Hidden windows may suspend animation frames and never finish the visual animation.
        const cleanupTimer = window.setTimeout(remove, 230)
        reducedMotion.addEventListener('change', remove)
        void fade.finished.then(remove, remove)
      })
    }
  }, [ref])
}
