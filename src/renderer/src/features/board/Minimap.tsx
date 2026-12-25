import { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef } from 'react'
import type { BoardItem } from '../../../../shared/board'
import { clamp, type Box } from './boardGeometry'
import { BOARD_COLOR_HEX, type BoardPalette, type BoardView } from './boardPaint'
import { tr } from '../../../../shared/i18n'

const WIDTH = 180
const HEIGHT = 120

export type Area = Box

export interface MinimapHandle {
  update(view: BoardView, width: number, height: number): void
}

/** Menor retângulo que contém todos os blocos, com folga e na proporção do minimapa. */
function surround(items: readonly BoardItem[]): Area {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const item of items) {
    left = Math.min(left, item.x)
    top = Math.min(top, item.y)
    right = Math.max(right, item.x + item.width)
    bottom = Math.max(bottom, item.y + item.height)
  }
  if (!Number.isFinite(left)) return { x: 0, y: 0, width: 1, height: 1 }
  const scale = Math.max((right - left) / WIDTH, (bottom - top) / HEIGHT) * 1.1 || 1
  const width = WIDTH * scale
  const height = HEIGHT * scale
  return { x: (left + right - width) / 2, y: (top + bottom - height) / 2, width, height }
}

/**
 * Visão geral do mural: os blocos ficam num canvas em cache, redesenhado só quando o
 * conteúdo muda; navegar pelo quadro só move o retângulo da tela por cima.
 */
export const Minimap = forwardRef<
  MinimapHandle,
  {
    items: BoardItem[]
    palette: BoardPalette
    onNavigate: (x: number, y: number) => void
  }
>(function Minimap({ items, palette, onNavigate }, ref): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const baseRef = useRef<HTMLCanvasElement | null>(null)
  const areaRef = useRef<Area>({ x: 0, y: 0, width: 1, height: 1 })
  // Durante o arraste o enquadramento fica parado; senão o mapa fugiria do ponteiro.
  const frozenRef = useRef<Area | null>(null)
  const lastRef = useRef<{ view: BoardView; width: number; height: number } | null>(null)

  const draw = useCallback((): void => {
    const canvas = canvasRef.current
    const last = lastRef.current
    if (!canvas || !last) return
    const dpr = window.devicePixelRatio || 1
    const pixelWidth = Math.round(WIDTH * dpr)
    const pixelHeight = Math.round(HEIGHT * dpr)
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth
      canvas.height = pixelHeight
    }
    const context = canvas.getContext('2d')
    if (!context) return
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    const base = baseRef.current
    if (base) context.drawImage(base, 0, 0, WIDTH, HEIGHT)
    if (!last.width || !last.height) return
    const area = frozenRef.current ?? areaRef.current
    const view = last.view
    const left = -view.x / view.zoom
    const top = -view.y / view.zoom
    const width = last.width / view.zoom
    const height = last.height / view.zoom
    const x = ((left - area.x) / area.width) * WIDTH
    const y = ((top - area.y) / area.height) * HEIGHT
    const right = ((left + width - area.x) / area.width) * WIDTH
    const bottom = ((top + height - area.y) / area.height) * HEIGHT
    const rx = clamp(x, 0, WIDTH)
    const ry = clamp(y, 0, HEIGHT)
    const rw = clamp(right, 0, WIDTH) - rx
    const rh = clamp(bottom, 0, HEIGHT) - ry
    if (rw < 0.5 || rh < 0.5) return
    context.globalAlpha = 0.18
    context.fillStyle = palette.primary
    context.fillRect(rx, ry, rw, rh)
    context.globalAlpha = 1
    context.strokeStyle = palette.primary
    context.lineWidth = 1.5
    context.strokeRect(rx, ry, rw, rh)
  }, [palette.primary])

  // Camada estática: refeita só quando os blocos ou o tema mudam.
  useLayoutEffect(() => {
    const area = surround(items)
    areaRef.current = area
    const dpr = window.devicePixelRatio || 1
    const pixelWidth = Math.round(WIDTH * dpr)
    const pixelHeight = Math.round(HEIGHT * dpr)
    const base = baseRef.current ?? document.createElement('canvas')
    if (base.width !== pixelWidth || base.height !== pixelHeight) {
      base.width = pixelWidth
      base.height = pixelHeight
    }
    const context = base.getContext('2d')
    if (context) {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, base.width, base.height)
      const scaleX = (WIDTH / area.width) * dpr
      const scaleY = (HEIGHT / area.height) * dpr
      context.setTransform(scaleX, 0, 0, scaleY, -area.x * scaleX, -area.y * scaleY)
      for (const item of items) {
        context.fillStyle = item.color ? BOARD_COLOR_HEX[item.color] : palette.subtle
        context.globalAlpha = 0.75
        context.beginPath()
        context.roundRect(item.x, item.y, item.width, item.height, 12)
        context.fill()
      }
      context.globalAlpha = 1
      baseRef.current = base
    }
    draw()
  }, [items, palette, draw])

  useImperativeHandle(
    ref,
    () => ({
      update(view, width, height) {
        lastRef.current = { view: { ...view }, width, height }
        draw()
      }
    }),
    [draw]
  )

  function navigate(event: React.PointerEvent): void {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const area = frozenRef.current ?? areaRef.current
    const x = clamp((event.clientX - rect.left) / rect.width, 0, 1)
    const y = clamp((event.clientY - rect.top) / rect.height, 0, 1)
    onNavigate(area.x + x * area.width, area.y + y * area.height)
  }

  return (
    <canvas
      ref={canvasRef}
      className="board-minimap"
      width={WIDTH}
      height={HEIGHT}
      style={{ width: WIDTH, height: HEIGHT }}
      role="img"
      aria-label={tr('minimap.minimapaDoMural')}
      onPointerDown={(event) => {
        event.stopPropagation()
        event.preventDefault()
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        frozenRef.current = areaRef.current
        navigate(event)
      }}
      onPointerMove={(event) => {
        if (frozenRef.current) navigate(event)
      }}
      onPointerUp={() => {
        frozenRef.current = null
        draw()
      }}
      onPointerCancel={() => {
        frozenRef.current = null
        draw()
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    />
  )
})
