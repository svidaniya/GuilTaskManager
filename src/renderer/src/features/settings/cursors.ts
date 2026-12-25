/**
 * Cursores do próprio aplicativo. O CSS declara `var(--cursor-nome, nome)`; sem as
 * variáveis (opção desligada) valem os cursores do sistema.
 */
const DARK = '#17181c'
const DEFAULT_COLOR = '#8b7cf6'
/** Lado do cursor na tela; o desenho usa uma grade de 32. */
const SIZE = 22
/** No hover a seta cresce até este lado, ao longo de `GROW_MS`. */
const HOVER_SIZE = 26
const GROW_MS = 140

/** Ponto ativo (x, y) e desenho na grade de 32. */
const SHAPES = (color: string): Record<string, [number, number, string]> => {
  // Traço fino na cor do app sobre um halo escuro, visível em tema claro ou escuro.
  const line = (path: string): string =>
    `<path d="${path}" fill="none" stroke="${DARK}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`
  const arrow = 'M5 4L27 13.5L17 17L13 27Z'
  // Contorno na cor do app e miolo escuro translúcido.
  const idle = `<path d="${arrow}" fill="${DARK}" fill-opacity="0.65" stroke="${color}" stroke-width="2.6" stroke-linejoin="round"/>`
  return {
    default: [5, 4, idle],
    // Sobre o que é clicável a mesma seta se enche de cor.
    pointer: [
      5,
      4,
      `<path d="${arrow}" fill="${color}" stroke="${color}" stroke-width="2.6" stroke-linejoin="round"/>`
    ],
    grab: [16, 16, line('M16 8a8 8 0 1 1 0 16a8 8 0 1 1 0-16')],
    grabbing: [16, 16, `<circle cx="16" cy="16" r="6" fill="${color}"/>`],
    text: [16, 16, line('M16 7v18M12 6h8M12 26h8')],
    'not-allowed': [16, 16, line('M16 7a9 9 0 1 1 0 18a9 9 0 1 1 0-18M10 10l12 12')],
    wait: [16, 16, line('M16 7a9 9 0 1 1-9 9')],
    help: [5, 4, idle + line('M21 23a3 3 0 1 1 4 2.8c-.8.3-1 .9-1 1.700M24 30.500v.1')],
    move: [16, 16, line('M16 6v20M6 16h20M13 9l3-3 3 3M13 23l3 3 3-3M9 13l-3 3 3 3M23 13l3 3-3 3')],
    'ew-resize': [16, 16, line('M6 16h20M11 11l-5 5 5 5M21 11l5 5-5 5')],
    'nwse-resize': [16, 16, line('M9 9l14 14M9 16V9h7M16 23h7v-7')],
    crosshair: [16, 16, line('M16 6v20M6 16h20')]
  }
}

/** Valor de `cursor` para um desenho, no tamanho pedido. */
function cursorValue(
  name: string,
  [x, y, drawing]: [number, number, string],
  size: number
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">${drawing}</svg>`
  const hot = (point: number): number => Math.round((point * size) / 32)
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hot(x)} ${hot(y)}, ${name}`
}

/**
 * O CSS não anima cursores: o crescimento do hover é uma sequência curta de tamanhos.
 * Devolve a função que desliga o efeito.
 */
function growOnHover(shape: [number, number, string]): () => void {
  const root = document.documentElement
  type Styled = HTMLElement | SVGElement
  let hovered: Styled | null = null
  let frame = 0
  const clickable = (item: Element): boolean => getComputedStyle(item).cursor.endsWith('pointer')
  // Só o elemento sob o mouse muda: mexer numa variável da raiz recalcularia a tela toda.
  const show = (element: Styled, size: number): void => {
    element.style.cursor = cursorValue('pointer', shape, size)
  }
  const release = (): void => {
    cancelAnimationFrame(frame)
    hovered?.style.removeProperty('cursor')
    hovered = null
  }

  const over = (event: Event): void => {
    let element = event.target instanceof Element ? event.target : null
    // Passar entre o ícone e o texto do mesmo botão não recomeça a animação.
    if (element && hovered?.contains(element)) return
    if (element && !clickable(element)) element = null
    while (element?.parentElement && clickable(element.parentElement))
      element = element.parentElement
    release()
    if (!(element instanceof HTMLElement || element instanceof SVGElement)) return
    const target = element
    hovered = target
    if (root.dataset.reduceMotion === 'true') return show(target, HOVER_SIZE)
    const start = performance.now()
    const step = (now: number): void => {
      const progress = Math.min(1, Math.max(0, (now - start) / GROW_MS))
      show(target, Math.round(SIZE + (HOVER_SIZE - SIZE) * (1 - (1 - progress) ** 3)))
      if (progress < 1) frame = requestAnimationFrame(step)
    }
    step(start)
  }

  document.addEventListener('pointerover', over)
  return () => {
    release()
    document.removeEventListener('pointerover', over)
  }
}

let stopGrowing: (() => void) | null = null

export function applyCustomCursor(enabled: boolean, color: string | null): void {
  const root = document.documentElement
  root.dataset.customCursor = String(enabled)
  stopGrowing?.()
  stopGrowing = null
  const shapes = SHAPES(color ?? DEFAULT_COLOR)
  for (const [name, shape] of Object.entries(shapes)) {
    if (enabled) root.style.setProperty(`--cursor-${name}`, cursorValue(name, shape, SIZE))
    else root.style.removeProperty(`--cursor-${name}`)
  }
  if (enabled) stopGrowing = growOnHover(shapes.pointer)
}
