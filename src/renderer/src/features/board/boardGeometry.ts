import {
  BOARD_SIDES,
  type BoardItem,
  type BoardLink,
  type BoardSide
} from '../../../../shared/board'

export interface Point {
  x: number
  y: number
}

export type Box = { x: number; y: number; width: number; height: number }

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

export const contains = (outer: Box, inner: Box): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height

export const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const NORMALS: Record<BoardSide, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 }
}

/** Meio de um dos lados do bloco, onde a linha encosta. */
export const anchor = (item: BoardItem, side: BoardSide): Point => ({
  x: item.x + (item.width * (1 + NORMALS[side].x)) / 2,
  y: item.y + (item.height * (1 + NORMALS[side].y)) / 2
})

export function nearestSide(item: BoardItem, point: Point): BoardSide {
  const distance = (side: BoardSide): number => {
    const { x, y } = anchor(item, side)
    return Math.hypot(point.x - x, point.y - y)
  }
  return BOARD_SIDES.reduce((best, side) => (distance(side) < distance(best) ? side : best))
}

/** Curva de Bézier cúbica que sai e chega perpendicular aos lados escolhidos. */
export interface Curve {
  x1: number
  y1: number
  c1x: number
  c1y: number
  c2x: number
  c2y: number
  x2: number
  y2: number
}

export function curvePoints(
  from: Point,
  fromSide: BoardSide,
  to: Point,
  toSide?: BoardSide
): Curve {
  const pull = clamp(Math.hypot(to.x - from.x, to.y - from.y) / 2, 30, 160)
  const start = NORMALS[fromSide]
  const end = toSide ? NORMALS[toSide] : { x: 0, y: 0 }
  return {
    x1: from.x,
    y1: from.y,
    c1x: from.x + start.x * pull,
    c1y: from.y + start.y * pull,
    c2x: to.x + end.x * pull,
    c2y: to.y + end.y * pull,
    x2: to.x,
    y2: to.y
  }
}

export function linkCurve(link: BoardLink, from: BoardItem, to: BoardItem): Curve {
  const fromSide = link.fromSide ?? nearestSide(from, anchor(to, 'top'))
  const toSide = link.toSide ?? nearestSide(to, anchor(from, fromSide))
  return curvePoints(anchor(from, fromSide), fromSide, anchor(to, toSide), toSide)
}

export interface LinkGeometry {
  link: BoardLink
  curve: Curve
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export function linkGeometry(link: BoardLink, from: BoardItem, to: BoardItem): LinkGeometry {
  const curve = linkCurve(link, from, to)
  return {
    link,
    curve,
    minX: Math.min(curve.x1, curve.c1x, curve.c2x, curve.x2),
    maxX: Math.max(curve.x1, curve.c1x, curve.c2x, curve.x2),
    minY: Math.min(curve.y1, curve.c1y, curve.c2y, curve.y2),
    maxY: Math.max(curve.y1, curve.c1y, curve.c2y, curve.y2)
  }
}

export function buildLinkGeometry(
  links: BoardLink[],
  byId: ReadonlyMap<string, BoardItem>
): LinkGeometry[] {
  const result: LinkGeometry[] = []
  for (const link of links) {
    const from = byId.get(link.from)
    const to = byId.get(link.to)
    if (!from || !to) continue
    result.push(linkGeometry(link, from, to))
  }
  return result
}

/** Grupos ficam atrás de todo mundo, como as molduras que são. */
export function orderedItems(items: BoardItem[]): BoardItem[] {
  const groups: BoardItem[] = []
  const others: BoardItem[] = []
  for (const item of items) (item.type === 'group' ? groups : others).push(item)
  return [...groups, ...others]
}

function pointAt(curve: Curve, t: number): Point {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return {
    x: a * curve.x1 + b * curve.c1x + c * curve.c2x + d * curve.x2,
    y: a * curve.y1 + b * curve.c1y + c * curve.c2y + d * curve.y2
  }
}

function segmentDistanceSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSq = dx * dx + dy * dy
  const t = lengthSq ? clamp(((px - ax) * dx + (py - ay) * dy) / lengthSq, 0, 1) : 0
  const x = ax + dx * t - px
  const y = ay + dy * t - py
  return x * x + y * y
}

/** Distância aproximada do ponto à curva, por uma poligonal curta. */
export function curveDistanceSq(curve: Curve, x: number, y: number, steps = 12): number {
  let best = Infinity
  let previous = { x: curve.x1, y: curve.y1 }
  for (let step = 1; step <= steps; step++) {
    const next = pointAt(curve, step / steps)
    const distance = segmentDistanceSq(x, y, previous.x, previous.y, next.x, next.y)
    if (distance < best) best = distance
    previous = next
  }
  return best
}

/** Ligação sob o ponteiro, com a mesma folga de 8px em qualquer zoom. */
export function linkAt(
  geometry: readonly LinkGeometry[],
  x: number,
  y: number,
  zoom: number,
  threshold = 8
): string | null {
  const reach = threshold / zoom
  const reachSq = reach * reach
  let best = reachSq
  let found: string | null = null
  for (const item of geometry) {
    if (
      x < item.minX - reach ||
      x > item.maxX + reach ||
      y < item.minY - reach ||
      y > item.maxY + reach
    )
      continue
    const distance = curveDistanceSq(item.curve, x, y)
    if (distance < best) {
      best = distance
      found = item.link.id
    }
  }
  return found
}
