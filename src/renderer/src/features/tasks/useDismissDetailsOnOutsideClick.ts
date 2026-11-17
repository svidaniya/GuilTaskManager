import { useEffect } from 'react'

export function useDismissDetailsOnOutsideClick(ref: { current: HTMLDetailsElement | null }): void {
  useEffect(() => {
    function handlePointerDown(event: PointerEvent): void {
      const details = ref.current
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [ref])
}
