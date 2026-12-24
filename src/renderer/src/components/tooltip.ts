/**
 * Dica padrão do app. Qualquer elemento com `title` ganha a dica estilizada no lugar da nativa,
 * sem mudança nos componentes.
 */
const SHOW_DELAY_MS = 350
const GAP = 8
const MARGIN = 6

export function installTooltips(): void {
  const bubble = document.createElement('div')
  bubble.className = 'app-tooltip'
  bubble.id = 'app-tooltip'
  bubble.setAttribute('role', 'tooltip')
  // Camada superior: fica acima de diálogos e menus sem disputar z-index.
  bubble.popover = 'manual'
  document.body.append(bubble)

  let target: Element | null = null
  let text = ''
  let addedLabel = false
  let timer = 0

  // Tira o `title` enquanto a dica vale, senão o navegador mostra a dele por cima.
  function take(element: Element): void {
    const title = element.getAttribute('title')
    if (title === null) return
    text = title
    element.removeAttribute('title')
    // Sem texto próprio, o `title` era o nome do elemento para leitores de tela.
    if (!element.hasAttribute('aria-label') && !element.textContent?.trim()) {
      element.setAttribute('aria-label', title)
      addedLabel = true
    }
  }

  function place(): void {
    if (!target) return
    const anchor = target.getBoundingClientRect()
    const size = bubble.getBoundingClientRect()
    const above = anchor.top - size.height - GAP
    const top = above >= MARGIN ? above : anchor.bottom + GAP
    const centered = anchor.left + anchor.width / 2 - size.width / 2
    const left = Math.max(MARGIN, Math.min(centered, window.innerWidth - size.width - MARGIN))
    bubble.style.top = `${Math.round(top)}px`
    bubble.style.left = `${Math.round(left)}px`
  }

  function show(): void {
    if (!target?.isConnected || !text) return
    bubble.textContent = text
    if (!bubble.matches(':popover-open')) bubble.showPopover()
    place()
  }

  function close(): void {
    window.clearTimeout(timer)
    if (bubble.matches(':popover-open')) bubble.hidePopover()
  }

  function release(): void {
    close()
    observer.disconnect()
    if (target) {
      if (text && !target.hasAttribute('title')) target.setAttribute('title', text)
      if (addedLabel) target.removeAttribute('aria-label')
    }
    target = null
    text = ''
    addedLabel = false
  }

  // O React pode trocar o `title` com a dica aberta (ex.: um botão que muda de estado).
  const observer = new MutationObserver(() => {
    if (!target?.hasAttribute('title')) return
    take(target)
    if (bubble.matches(':popover-open')) show()
  })

  function open(element: Element | null | undefined): void {
    if (!element || element === target) return
    release()
    target = element
    take(element)
    observer.observe(element, { attributes: true, attributeFilter: ['title'] })
    timer = window.setTimeout(show, SHOW_DELAY_MS)
  }

  const holder = (node: EventTarget | null): Element | null =>
    node instanceof Element ? node.closest('[title]') : null

  document.addEventListener('pointerover', (event) => {
    if (target && event.target instanceof Node && target.contains(event.target)) {
      const inner = holder(event.target)
      if (inner && target.contains(inner)) open(inner)
      return
    }
    release()
    open(holder(event.target))
  })
  document.addEventListener('pointerout', (event) => {
    if (!event.relatedTarget) release()
  })
  document.addEventListener('focusin', (event) => {
    if (event.target instanceof Element && event.target.matches(':focus-visible'))
      open(holder(event.target))
  })
  document.addEventListener('focusout', release)
  document.addEventListener('pointerdown', close, true)
  document.addEventListener('scroll', close, true)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close()
  })
}
