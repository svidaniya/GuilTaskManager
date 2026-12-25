import { useEffect, useState } from 'react'
import { type BoardColor, type BoardItem, type BoardSide } from '../../../../shared/board'
import { anchor, curvePoints, type Curve, type LinkGeometry, type Point } from './boardGeometry'

/** Mesmas cores dos `[data-color]` do board.css, para o canvas e o minimapa. */
export const BOARD_COLOR_HEX: Record<BoardColor, string> = {
  purple: '#9a8cff',
  blue: '#5aa7e8',
  green: '#5fbf8a',
  yellow: '#dcab3f',
  red: '#e47272',
  pink: '#dd7bb5'
}

export interface BoardView {
  x: number
  y: number
  zoom: number
}

export interface BoardPalette {
  surface: string
  muted: string
  subtle: string
  primary: string
  /** Cor sólida de um bloco simples, já misturada com a superfície. */
  block: (color: BoardColor | null) => string
}

/** Aceita hex e o `rgb(...)` que o getComputedStyle devolve para as variáveis do tema. */
function parseColor(value: string): [number, number, number] | null {
  const text = value.trim()
  const hex = text.replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(hex))
    return [hex[0] + hex[0], hex[1] + hex[1], hex[2] + hex[2]].map((part) =>
      parseInt(part, 16)
    ) as [number, number, number]
  if (/^[0-9a-f]{6}$/i.test(hex))
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16)
    ]
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(text)
  if (rgb)
    return [Math.round(Number(rgb[1])), Math.round(Number(rgb[2])), Math.round(Number(rgb[3]))]
  return null
}

/** Mistura duas cores em sRGB; devolve null quando alguma está num formato desconhecido. */
function mixColors(color: string, base: string, weight: number): string | null {
  const a = parseColor(color)
  const b = parseColor(base)
  if (!a || !b) return null
  const mix = a.map((channel, index) => Math.round(channel * weight + b[index] * (1 - weight)))
  return `rgb(${mix[0]}, ${mix[1]}, ${mix[2]})`
}

export function readBoardPalette(): BoardPalette {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string): string =>
    style.getPropertyValue(name).trim() || fallback
  const surface = read('--surface', '#191a1e')
  const muted = read('--muted', '#9698a2')
  const subtle = read('--subtle', '#696b75')
  const primary = read('--primary', '#9a8cff')
  const mixed = new Map<string, string>()
  const mix = (color: string): string => {
    const key = `${color}/${surface}`
    let value = mixed.get(key)
    if (value === undefined) {
      value = mixColors(color, surface, 0.55) ?? color
      mixed.set(key, value)
    }
    return value
  }
  return {
    surface,
    muted,
    subtle,
    primary,
    block: (color) => mix(color ? BOARD_COLOR_HEX[color] : muted)
  }
}

/** Cores do tema atual, atualizadas quando o tema ou a cor primária mudam. */
export function useBoardPalette(): BoardPalette {
  const [palette, setPalette] = useState<BoardPalette>(readBoardPalette)
  useEffect(() => {
    const root = document.documentElement
    const update = (): void => setPalette(readBoardPalette())
    const observer = new MutationObserver(update)
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme', 'style'] })
    update()
    return () => observer.disconnect()
  }, [])
  return palette
}

export interface PendingLink {
  from: string
  side: BoardSide
  to: Point
}

/**
 * Camada das ligações em cache: só é refeita quando o conteúdo, a view, o tema ou
 * o modo (simples durante o gesto) mudam. Hidratar cartões e destacar uma ligação
 * reaproveitam a mesma imagem.
 */
export interface LinkLayerCache {
  canvas: HTMLCanvasElement | null
  key: {
    geometry: readonly LinkGeometry[]
    x: number
    y: number
    zoom: number
    width: number
    height: number
    dpr: number
    color: string
    simplified: boolean
  } | null
}

export function createLinkLayerCache(): LinkLayerCache {
  return { canvas: null, key: null }
}

export interface SceneInput {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  width: number
  height: number
  dpr: number
  view: BoardView
  items: readonly BoardItem[]
  byId: ReadonlyMap<string, BoardItem>
  links: readonly LinkGeometry[]
  /** Blocos com cartão de verdade no DOM; os demais viram blocos simples aqui. */
  detailed: ReadonlySet<string>
  chosen: ReadonlySet<string>
  selectedLink: string | null
  hoverLink: string | null
  pending: PendingLink | null
  palette: BoardPalette
  /** Navegando ou arrastando: ligações viram segmentos retos em um traço só. */
  simplified: boolean
  linkLayer: LinkLayerCache
}

function arrowHead(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  dx: number,
  dy: number,
  size: number
): void {
  const length = Math.hypot(dx, dy)
  if (!length) return
  const ux = dx / length
  const uy = dy / length
  const scale = size / 13
  const half = 6.5 * scale
  const baseX = x - ux * 11.7 * scale
  const baseY = y - uy * 11.7 * scale
  context.beginPath()
  context.moveTo(x + ux * 1.3 * scale, y + uy * 1.3 * scale)
  context.lineTo(baseX - uy * half, baseY + ux * half)
  context.lineTo(baseX + uy * half, baseY - ux * half)
  context.closePath()
  context.fill()
}

/** Traça uma ligação em coordenadas de tela (a transformação já é só o dpr). */
function paintLink(
  context: CanvasRenderingContext2D,
  item: LinkGeometry,
  view: BoardView,
  palette: BoardPalette,
  strong: boolean
): void {
  const { x: offsetX, y: offsetY, zoom } = view
  const curve = item.curve
  const x1 = offsetX + curve.x1 * zoom
  const y1 = offsetY + curve.y1 * zoom
  const c1x = offsetX + curve.c1x * zoom
  const c1y = offsetY + curve.c1y * zoom
  const c2x = offsetX + curve.c2x * zoom
  const c2y = offsetY + curve.c2y * zoom
  const x2 = offsetX + curve.x2 * zoom
  const y2 = offsetY + curve.y2 * zoom
  context.beginPath()
  context.moveTo(x1, y1)
  context.bezierCurveTo(c1x, c1y, c2x, c2y, x2, y2)
  context.strokeStyle = palette.primary
  context.globalAlpha = strong ? 1 : 0.7
  context.lineWidth = strong ? Math.max(1.5, 3 * zoom) : Math.max(1.1, 2 * zoom)
  if (item.link.dashed) context.setLineDash([Math.max(2, 8 * zoom), Math.max(2, 7 * zoom)])
  else context.setLineDash([])
  context.stroke()
  if (!item.link.arrow) return
  const size = 13 * zoom
  if (size < 3) return
  context.fillStyle = palette.primary
  arrowHead(context, x2, y2, c2x - x2, c2y - y2, size)
  if (item.link.arrow === 'both') arrowHead(context, x1, y1, c1x - x1, c1y - y1, size)
}

function boundsVisible(
  item: LinkGeometry,
  view: BoardView,
  width: number,
  height: number
): boolean {
  const left = view.x + item.minX * view.zoom
  const right = view.x + item.maxX * view.zoom
  if (right < -2 || left > width + 2) return false
  const top = view.y + item.minY * view.zoom
  const bottom = view.y + item.maxY * view.zoom
  return bottom >= -2 && top <= height + 2
}

function linkLayerCanvas(input: SceneInput): HTMLCanvasElement {
  const { linkLayer, links, view, width, height, dpr, palette, simplified } = input
  const pixelWidth = Math.max(1, Math.round(width * dpr))
  const pixelHeight = Math.max(1, Math.round(height * dpr))
  const key = {
    geometry: links,
    x: view.x,
    y: view.y,
    zoom: view.zoom,
    width,
    height,
    dpr,
    color: palette.primary,
    simplified
  }
  const previous = linkLayer.key
  const same =
    previous &&
    previous.geometry === key.geometry &&
    previous.x === key.x &&
    previous.y === key.y &&
    previous.zoom === key.zoom &&
    previous.width === key.width &&
    previous.height === key.height &&
    previous.dpr === key.dpr &&
    previous.color === key.color &&
    previous.simplified === key.simplified
  const canvas = linkLayer.canvas ?? document.createElement('canvas')
  linkLayer.canvas = canvas
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
    linkLayer.key = null
  }
  if (same && linkLayer.key) return canvas
  linkLayer.key = key
  const context = canvas.getContext('2d')
  if (!context) return canvas
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.globalAlpha = 1
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.setTransform(dpr, 0, 0, dpr, 0, 0)
  context.lineCap = 'butt'
  if (simplified) {
    // Um único traço por estilo: milhares de ligações custam quase nada por quadro.
    const solid = new Path2D()
    const dashed = new Path2D()
    let hasSolid = false
    let hasDashed = false
    for (const item of links) {
      if (!boundsVisible(item, view, width, height)) continue
      const curve = item.curve
      const x1 = view.x + curve.x1 * view.zoom
      const y1 = view.y + curve.y1 * view.zoom
      const x2 = view.x + curve.x2 * view.zoom
      const y2 = view.y + curve.y2 * view.zoom
      const path = item.link.dashed ? dashed : solid
      path.moveTo(x1, y1)
      path.lineTo(x2, y2)
      if (item.link.dashed) hasDashed = true
      else hasSolid = true
    }
    context.strokeStyle = palette.primary
    context.globalAlpha = 0.7
    context.lineWidth = Math.max(1.1, 2 * view.zoom)
    if (hasSolid) context.stroke(solid)
    if (hasDashed) {
      context.setLineDash([Math.max(2, 8 * view.zoom), Math.max(2, 7 * view.zoom)])
      context.stroke(dashed)
      context.setLineDash([])
    }
  } else {
    for (const item of links) {
      if (!boundsVisible(item, view, width, height)) continue
      paintLink(context, item, view, palette, false)
    }
  }
  context.globalAlpha = 1
  context.setLineDash([])
  return canvas
}

/** Desenha ligações (em cache) e os blocos sem cartão no DOM. */
export function drawBoardScene(input: SceneInput): void {
  const {
    canvas,
    context: ctx,
    width,
    height,
    dpr,
    view,
    items,
    byId,
    links,
    detailed,
    chosen,
    selectedLink,
    hoverLink,
    pending,
    palette
  } = input
  const pixelWidth = Math.max(1, Math.round(width * dpr))
  const pixelHeight = Math.max(1, Math.round(height * dpr))
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  if (!width || !height) return

  // Ligações: camada em cache, copiada pixel a pixel.
  const layer = linkLayerCanvas(input)
  ctx.drawImage(layer, 0, 0)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.lineCap = 'butt'
  if (selectedLink || hoverLink) {
    for (const item of links) {
      if (item.link.id !== selectedLink && item.link.id !== hoverLink) continue
      paintLink(ctx, item, view, palette, true)
    }
    ctx.setLineDash([])
    ctx.globalAlpha = 1
  }
  if (pending) {
    const from = byId.get(pending.from)
    if (from) {
      const curve: Curve = curvePoints(anchor(from, pending.side), pending.side, pending.to)
      ctx.beginPath()
      ctx.moveTo(view.x + curve.x1 * view.zoom, view.y + curve.y1 * view.zoom)
      ctx.bezierCurveTo(
        view.x + curve.c1x * view.zoom,
        view.y + curve.c1y * view.zoom,
        view.x + curve.c2x * view.zoom,
        view.y + curve.c2y * view.zoom,
        view.x + curve.x2 * view.zoom,
        view.y + curve.y2 * view.zoom
      )
      ctx.strokeStyle = palette.primary
      ctx.globalAlpha = 0.7
      ctx.lineWidth = Math.max(1.1, 2 * view.zoom)
      ctx.setLineDash([Math.max(2, 6 * view.zoom), Math.max(2, 5 * view.zoom)])
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1
    }
  }

  // Blocos simples, em coordenadas do mundo.
  const { x: offsetX, y: offsetY, zoom } = view
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * offsetX, dpr * offsetY)
  const viewMinX = -offsetX / zoom
  const viewMinY = -offsetY / zoom
  const viewMaxX = (width - offsetX) / zoom
  const viewMaxY = (height - offsetY) / zoom
  // Milhares de blocos simples: um só caminho por cor/estilo, preenchido de uma vez.
  const radius = 14
  const fills = new Map<string, Path2D>()
  const frames = new Map<string, Path2D>()
  const outlines = new Path2D()
  let hasOutlines = false
  for (const item of items) {
    if (detailed.has(item.id)) continue
    if (
      item.x > viewMaxX ||
      item.x + item.width < viewMinX ||
      item.y > viewMaxY ||
      item.y + item.height < viewMinY
    )
      continue
    if (item.type === 'group') {
      const color = item.color ? BOARD_COLOR_HEX[item.color] : palette.muted
      let path = frames.get(color)
      if (!path) {
        path = new Path2D()
        frames.set(color, path)
      }
      path.roundRect(item.x, item.y, item.width, item.height, radius)
    } else {
      const fill = palette.block(item.color)
      let path = fills.get(fill)
      if (!path) {
        path = new Path2D()
        fills.set(fill, path)
      }
      path.roundRect(item.x, item.y, item.width, item.height, radius)
    }
    if (chosen.has(item.id)) {
      const offset = 6
      outlines.roundRect(
        item.x - offset,
        item.y - offset,
        item.width + offset * 2,
        item.height + offset * 2,
        radius + offset
      )
      hasOutlines = true
    }
  }
  if (frames.size) {
    ctx.globalAlpha = 0.55
    ctx.lineWidth = 6
    ctx.setLineDash([12, 9])
    for (const [color, path] of frames) {
      ctx.strokeStyle = color
      ctx.stroke(path)
    }
    ctx.setLineDash([])
    ctx.globalAlpha = 1
  }
  for (const [fill, path] of fills) {
    ctx.fillStyle = fill
    ctx.fill(path)
  }
  if (hasOutlines) {
    ctx.strokeStyle = palette.primary
    ctx.lineWidth = 12
    ctx.stroke(outlines)
  }
  ctx.globalAlpha = 1
  ctx.globalAlpha = 1
}
