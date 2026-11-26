import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function AppToast({
  className,
  role = 'status',
  autoClose = true,
  autoCloseSeconds = 4,
  onClose,
  children
}: {
  className: string
  role?: 'status' | 'alert'
  autoClose?: boolean
  autoCloseSeconds?: number
  onClose: () => void
  children: ReactNode
}): React.JSX.Element {
  const ref = useRef<HTMLElement>(null)
  const onCloseRef = useRef(onClose)

  useLayoutEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!autoClose) return
    const seconds = Number.isFinite(autoCloseSeconds) && autoCloseSeconds > 0 ? autoCloseSeconds : 4
    const timer = window.setTimeout(() => onCloseRef.current(), seconds * 1000)
    return () => window.clearTimeout(timer)
  }, [autoClose, autoCloseSeconds])

  useLayoutEffect(() => {
    const toast = ref.current
    if (!toast) return
    return () => {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
      if (document.documentElement.dataset.reduceMotion === 'true' || reducedMotion.matches) return

      const bounds = toast.getBoundingClientRect()
      const snapshot = toast.cloneNode(true) as HTMLElement
      queueMicrotask(() => {
        if (toast.isConnected) return
        snapshot.inert = true
        snapshot.setAttribute('aria-hidden', 'true')
        snapshot.removeAttribute('role')
        snapshot.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'))
        Object.assign(snapshot.style, {
          position: 'fixed',
          top: `${bounds.top}px`,
          left: `${bounds.left}px`,
          right: 'auto',
          bottom: 'auto',
          width: `${bounds.width}px`,
          height: `${bounds.height}px`,
          margin: '0',
          animation: 'none',
          pointerEvents: 'none'
        })
        document.body.append(snapshot)
        const animation = snapshot.animate(
          [
            { opacity: 1, transform: 'translateX(0)' },
            { opacity: 0, transform: 'translateX(16px)' }
          ],
          { duration: 180, easing: 'ease-in', fill: 'forwards' }
        )
        const remove = (): void => {
          window.clearTimeout(timeout)
          snapshot.remove()
          animation.cancel()
          reducedMotion.removeEventListener('change', remove)
        }
        const timeout = window.setTimeout(remove, 230)
        reducedMotion.addEventListener('change', remove)
        void animation.finished.then(remove, remove)
      })
    }
  }, [])

  return createPortal(
    <aside ref={ref} className={`app-toast ${className}`} role={role}>
      {children}
    </aside>,
    document.body
  )
}
