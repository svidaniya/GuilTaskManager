import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Copy, Minus, Square, X } from 'lucide-react'
import icon from '../../../../resources/icon.png'
import { tr } from '../../../shared/i18n'

function TitleBar(): React.JSX.Element {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void window.api.window.isMaximized().then(setMaximized)
    return window.api.window.onMaximizedChange(setMaximized)
  }, [])

  const maximizeLabel = maximized ? tr('titleBar.restaurar') : tr('titleBar.maximizar')
  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <img src={icon} alt="" />
        <span>GuiL</span>
      </div>
      <div className="titlebar-controls">
        <button
          type="button"
          aria-label={tr('titleBar.minimizar')}
          onClick={window.api.window.minimize}
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          aria-label={maximizeLabel}
          title={maximizeLabel}
          onClick={window.api.window.toggleMaximize}
        >
          {maximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button
          type="button"
          className="titlebar-close"
          aria-label={tr('modal.fechar')}
          onClick={window.api.window.close}
        >
          <X size={16} />
        </button>
      </div>
    </header>
  )
}

/** Fora de #root, para aparecer em todas as telas e não rolar com o conteúdo. */
export function mountTitleBar(): void {
  if (!window.api?.window?.hasCustomTitleBar) return
  document.documentElement.dataset.titlebar = 'custom'
  const container = document.createElement('div')
  document.body.prepend(container)
  createRoot(container).render(<TitleBar />)
}
