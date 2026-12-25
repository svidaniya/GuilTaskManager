import { useCallback, useEffect, useRef, useState, useMemo, memo, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Maximize, Minus, Plus, Undo2, Trash2, Copy } from 'lucide-react'
import {
  BOARD_ITEM_TYPES,
  MAX_BOARD_COORDINATE,
  MAX_BOARD_ITEMS,
  MAX_BOARD_ITEM_SIZE,
  MAX_BOARD_LINKS,
  MAX_BOARD_TEXT_LENGTH,
  MAX_BOARD_URL_LENGTH,
  MIN_BOARD_ITEM_HEIGHT,
  MIN_BOARD_ITEM_WIDTH,
  emptyBoard,
  isWebUrl,
  youtubeVideoId,
  type BoardContent,
  type BoardItem,
  type BoardItemType,
  type BoardLink,
  type BoardSide,
  validateBoardContent
} from '../../../../shared/board'
import type { Task } from '../../../../shared/task'
import { data } from '../../api/data'
import { Button } from '../../components/ui'
import { PROFILE_DATA_CHANGED_EVENT } from '../workspaces/profileDataEvent'
import { BoardCard, type CardPatch } from './BoardCard'
import { setBoardPresence } from './boardIndex'
import { Minimap, type MinimapHandle } from './Minimap'
import { LinkMenu } from './LinkMenu'
import { OPEN_TASK_EVENT } from './boardEvents'
import { BOARD_TYPES } from './boardTypes'
import {
  clamp,
  contains,
  linkAt,
  linkGeometry,
  nearestSide,
  orderedItems,
  overlaps,
  type LinkGeometry,
  type Point
} from './boardGeometry'
import {
  createLinkLayerCache,
  drawBoardScene,
  useBoardPalette,
  type BoardPalette,
  type BoardView,
  type LinkLayerCache
} from './boardPaint'
import './board.css'
import { tr } from '../../../../shared/i18n'

/** Identifica o bloco arrastado da barra lateral. É só um nome interno: não precisa mudar. */
const DRAG_TYPE = 'application/x-guil-board-item'
/**
 * Zoom mais afastado permitido (0.05 = 5%).
 * Menor: dá para afastar mais. Maior: o afastamento para antes.
 */
const MIN_ZOOM = 0.035
/**
 * Abaixo deste zoom os pontinhos do fundo ficam 5x mais espaçados. Só muda o visual.
 * Maior: espaçam mais cedo. Menor: ficam juntos por mais tempo e podem virar um borrão.
 */
const FAR_ZOOM = 0.25
/**
 * Abaixo deste zoom todos os cartões (menos os em edição) viram blocos simples.
 * Maior: viram blocos mais cedo, mais leve. Menor: o conteúdo aparece mesmo de longe, mais pesado.
 */
const DETAIL_ZOOM = 0.25
/**
 * Zoom mais próximo permitido (2 = 200%).
 * Maior: dá para aproximar mais. Menor: a aproximação para antes.
 */
const MAX_ZOOM = 2
/**
 * Quantos cartões novos são montados por quadro.
 * Maior: a tela se completa mais rápido, mas pode dar travadinha.
 * Menor: mais fluido, mas os cartões aparecem aos poucos.
 */
const BATCH = 2
/**
 * Faixa em volta da tela (em pixels) em que os cartões já ficam prontos.
 * Maior: menos blocos surgindo ao andar pelo mural, mas mais cartões na memória.
 * Menor: mais leve, mas dá para ver os cartões sendo montados na borda.
 */
const MARGIN = 512
/**
 * Teto de cartões completos ao mesmo tempo; o resto aparece como bloco simples.
 * Os que já estão na tela ou em edição continuam completos, mesmo passando do teto.
 * Maior: mais conteúdo visível, mais memória e lentidão. Menor: mais leve, mais blocos.
 */
const MAX_DETAILED = 64
/**
 * Espera (ms) depois de rolar ou dar zoom antes de trocar os blocos por cartões.
 * Maior: menos trabalho enquanto navega, mas o conteúdo demora a aparecer.
 * Menor: aparece mais rápido, mas pode engasgar entre uma rolada e outra.
 */
const SETTLE_MS = 5

/**
 * Cartão que só é refeito quando ele mesmo muda. As funções recebidas passam por
 * `actions`, então as guardadas de uma renderização anterior continuam atuais.
 */
const Card = memo(
  BoardCard,
  (before, after) =>
    before.item === after.item &&
    before.editing === after.editing &&
    before.linkTarget === after.linkTarget &&
    before.selected === after.selected
)
/**
 * Espera (ms) depois da última alteração para salvar o mural.
 * Maior: grava menos vezes. Menor: salva mais cedo, com mais gravações.
 */
const SAVE_DELAY_MS = 500

const NO_ITEMS: BoardItem[] = []
const NO_MAP: ReadonlyMap<string, BoardItem> = new Map()
const NO_LINKS: LinkGeometry[] = []

/**
 * Tempo (ms) em que o bloco simples fica por baixo do cartão que está surgindo.
 * Deve ficar acima dos 150 ms da animação no board.css: abaixo disso o cartão pisca.
 * Muito maior: o bloco fica sobrando por baixo por mais tempo.
 */
const REVEAL_MS = 180

/** Cartões com fundo próprio podem aparecer por cima do bloco sem piscar. */
const hasOpaqueCard = (type: BoardItemType): boolean =>
  type !== 'text' && type !== 'group' && type !== 'flashcard'

interface LinkEntry {
  link: BoardLink
  from: BoardItem
  to: BoardItem
  geometry: LinkGeometry
}

type Gesture =
  | { kind: 'pan'; start: Point; origin: Point }
  | {
      kind: 'move' | 'resize'
      id: string
      start: Point
      origin: Point
      /** Blocos dentro do grupo arrastado, que andam junto. */
      carried: { id: string; x: number; y: number }[]
    }
  | { kind: 'link'; id: string; side: BoardSide }
  /** Retângulo de seleção; `from` está em coordenadas do mural. */
  | { kind: 'select'; start: Point; from: Point }

interface PendingLinkState {
  from: string
  side: BoardSide
  to: Point
  over: string | null
}

/** Identifica blocos copiados na área de transferência. É só um nome interno: não precisa mudar. */
const CLIPBOARD_TYPE = 'application/x-guil-board'

const sameMembers = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => {
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
}

/** Com um mural aberto por cima de outro, só o de cima cuida de copiar e colar. */
function isTopBoard(root: HTMLElement | null): boolean {
  if (!root) return false
  const boards = document.querySelectorAll('.task-board')
  return boards[boards.length - 1] === root
}

/** Mural que ainda não é de uma tarefa: fica na memória de quem o abriu. */
export interface BoardDraft {
  title: string
  content: BoardContent | null
  onChange: (content: BoardContent | null) => void
}

export function TaskBoard({
  task,
  draft,
  onClose
}: {
  onClose: () => void
} & (
  { task: Task; draft?: undefined } | { task?: undefined; draft: BoardDraft }
)): React.JSX.Element {
  const taskId = task?.id ?? ''
  const title = task?.title ?? draft?.title ?? ''
  // O rascunho muda a cada renderização de quem abriu; a carga não pode repetir por isso.
  const draftRef = useRef(draft)
  useLayoutEffect(() => {
    draftRef.current = draft
  })
  const palette = useBoardPalette()
  const [content, setContent] = useState<BoardContent | null>(null)
  const [status, setStatus] = useState<'saved' | 'saving' | 'error'>('saved')
  const [error, setError] = useState('')
  const [removed, setRemoved] = useState<{ items: BoardItem[]; links: BoardLink[] }[]>([])
  const [linking, setLinking] = useState(false)
  const [busy, setBusy] = useState(false)
  // Ligação com o menu de estilo aberto, e onde ele foi aberto (coordenadas do mural).
  const [selected, setSelected] = useState<{ id: string; at: Point } | null>(null)
  // Mural aberto por um atalho, por cima deste.
  // Blocos escolhidos pelo retângulo, e o retângulo enquanto é desenhado.
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [selecting, setSelecting] = useState(false)
  const [openedTask, setOpenedTask] = useState<Task | null>(null)
  // Só de tela: blocos novos nascem em edição; os já salvos abrem em visualização.
  const [editing, setEditing] = useState<ReadonlySet<string>>(new Set())
  // Cartões com conteúdo completo no DOM; os demais são desenhados no canvas.
  const [ready, setReady] = useState<ReadonlySet<string>>(new Set())
  // Bloco sob a ligação sendo puxada; só muda quando troca de alvo.
  const [pendingOver, setPendingOver] = useState<string | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const canvasLayerRef = useRef<HTMLCanvasElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const zoomLabelRef = useRef<HTMLSpanElement>(null)
  const linkMenuRef = useRef<HTMLDivElement>(null)
  const selectionAreaRef = useRef<HTMLDivElement>(null)
  const minimapRef = useRef<MinimapHandle>(null)
  const gesture = useRef<Gesture | null>(null)
  /** Onde o mouse está sobre o quadro, para colar ali. */
  const pointer = useRef<Point | null>(null)
  // Gravação: `dirty` é o que ainda não foi enviado; `queue` mantém a ordem dos envios.
  const dirty = useRef<BoardContent | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const queue = useRef<Promise<boolean>>(Promise.resolve(true))

  // A view vive fora do React: pan e zoom só reescrevem estes valores e o DOM.
  const viewRef = useRef<BoardView>({ x: 0, y: 0, zoom: 1 })
  const frameRef = useRef(0)
  const motionRef = useRef(false)
  const idleTimer = useRef<number | undefined>(undefined)
  const hydrationFrame = useRef(0)
  const hydrateRef = useRef<() => void>(() => {})
  const sizeRef = useRef(size)
  const contentRef = useRef<BoardContent | null>(null)
  const readyRef = useRef<ReadonlySet<string>>(new Set())
  const editingRef = useRef<ReadonlySet<string>>(new Set())
  const chosenRef = useRef<ReadonlySet<string>>(new Set())
  const selectedRef = useRef<{ id: string; at: Point } | null>(null)
  const paletteRef = useRef<BoardPalette>(palette)
  const pendingRef = useRef<PendingLinkState | null>(null)
  const hoverLinkRef = useRef<string | null>(null)
  const selectingRef = useRef(false)
  /** Blocos simples que continuam desenhados por baixo de um cartão recém-montado. */
  const ghostRef = useRef<Set<string>>(new Set())
  const ghostTimer = useRef<number | undefined>(undefined)
  const clipboardRef = useRef<{
    copy: (event: ClipboardEvent) => void
    paste: (event: ClipboardEvent) => void
  }>({ copy: () => {}, paste: () => {} })
  const linkLayerRef = useRef<LinkLayerCache>(createLinkLayerCache())
  const linkCache = useRef<{
    content: BoardContent
    byId: Map<string, BoardItem>
    ordered: BoardItem[]
    geometry: LinkGeometry[]
    entries: Map<string, LinkEntry>
  } | null>(null)

  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current)
    queue.current = queue.current.then(async () => {
      const next = dirty.current
      if (!next) return true
      dirty.current = null
      try {
        if (taskId) {
          await data.boards.save(taskId, next)
          setBoardPresence(taskId, next.items.length > 0)
        } else draftRef.current?.onChange(next.items.length ? next : null)
        if (!dirty.current) setStatus('saved')
        setError('')
        return true
      } catch (cause) {
        dirty.current ??= next
        setStatus('error')
        setError(cause instanceof Error ? cause.message : tr('taskBoard.naoFoiPossivelSalvarO'))
        return false
      }
    })
    return queue.current
  }, [taskId])

  const change = useCallback(
    (update: (current: BoardContent) => BoardContent): void => {
      setContent((current) => {
        if (!current) return current
        const next = update(current)
        if (next === current) return current
        dirty.current = next
        setStatus('saving')
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS)
        return next
      })
    },
    [flush]
  )

  const load = useCallback(
    (): Promise<void> =>
      (taskId
        ? data.boards.get(taskId)
        : Promise.resolve(draftRef.current?.content ?? emptyBoard())
      ).then(
        (board) => {
          setContent(board)
          setRemoved([])
          setReady(new Set())
          setError('')
          const rect = canvasRef.current?.getBoundingClientRect()
          if (rect) viewRef.current = fit(board.items, rect)
        },
        (cause: unknown) => {
          setError(cause instanceof Error ? cause.message : tr('taskBoard.naoFoiPossivelAbrirO'))
        }
      ),
    [taskId]
  )

  useEffect(() => {
    void load()
    // Dados recebidos de outro computador substituem o que está aberto.
    const reload = (): void => {
      window.clearTimeout(timer.current)
      dirty.current = null
      void load()
    }
    window.addEventListener(PROFILE_DATA_CHANGED_EVENT, reload)
    return () => {
      window.removeEventListener(PROFILE_DATA_CHANGED_EVENT, reload)
      void flush()
    }
  }, [load, flush])

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    rootRef.current?.focus()
    return () => previous?.focus()
  }, [])

  const getSceneCache = useCallback(() => {
    const current = contentRef.current
    if (!current) return null
    const cached = linkCache.current
    if (cached && cached.content === current) return cached
    const byId = new Map<string, BoardItem>()
    for (const item of current.items) byId.set(item.id, item)
    // Só as ligações de blocos que mudaram de verdade são recalculadas: arrastar um
    // bloco num mural de milhares não refaz a geometria do resto.
    const previous = cached?.entries
    const entries = new Map<string, LinkEntry>()
    const geometry: LinkGeometry[] = []
    for (const link of current.links) {
      const from = byId.get(link.from)
      const to = byId.get(link.to)
      if (!from || !to) continue
      const old = previous?.get(link.id)
      const entry =
        old && old.link === link && old.from === from && old.to === to
          ? old
          : { link, from, to, geometry: linkGeometry(link, from, to) }
      entries.set(link.id, entry)
      geometry.push(entry.geometry)
    }
    const next = {
      content: current,
      byId,
      ordered: orderedItems(current.items),
      geometry,
      entries
    }
    linkCache.current = next
    return next
  }, [])

  const drawScene = useCallback((): void => {
    const canvas = canvasLayerRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    const cache = getSceneCache()
    let detailed: ReadonlySet<string> = readyRef.current
    if (editingRef.current.size) {
      const combined = new Set(readyRef.current)
      for (const id of editingRef.current) combined.add(id)
      detailed = combined
    }
    if (ghostRef.current.size) {
      const solid = new Set<string>()
      for (const id of detailed) if (!ghostRef.current.has(id)) solid.add(id)
      detailed = solid
    }
    const active = gesture.current
    drawBoardScene({
      canvas,
      context,
      width: sizeRef.current.width,
      height: sizeRef.current.height,
      dpr: window.devicePixelRatio || 1,
      view: viewRef.current,
      items: cache?.ordered ?? NO_ITEMS,
      byId: cache?.byId ?? NO_MAP,
      links: cache?.geometry ?? NO_LINKS,
      detailed,
      chosen: chosenRef.current,
      selectedLink: selectedRef.current?.id ?? null,
      hoverLink: hoverLinkRef.current,
      pending: pendingRef.current,
      palette: paletteRef.current,
      simplified: motionRef.current || active?.kind === 'move' || active?.kind === 'resize',
      linkLayer: linkLayerRef.current
    })
  }, [getSceneCache])

  const applyViewNow = useCallback((): void => {
    const view = viewRef.current
    const world = worldRef.current
    if (world) world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`
    const grid = gridRef.current
    if (grid) {
      const dot = 24 * view.zoom * (view.zoom < FAR_ZOOM ? 5 : 1)
      grid.style.backgroundSize = `${dot}px ${dot}px`
      grid.style.transform = `translate(${view.x % dot}px, ${view.y % dot}px)`
    }
    if (zoomLabelRef.current) zoomLabelRef.current.textContent = `${Math.round(view.zoom * 100)}%`
    minimapRef.current?.update(view, sizeRef.current.width, sizeRef.current.height)
    const currentSelected = selectedRef.current
    const anchorElement = linkMenuRef.current
    if (anchorElement && currentSelected)
      anchorElement.style.transform = `translate(${currentSelected.at.x * view.zoom + view.x}px, ${currentSelected.at.y * view.zoom + view.y}px)`
    // Os cartões em edição ficam: esvaziá-los aqui faria o `hydrate` devolvê-los sem parar.
    if (view.zoom < DETAIL_ZOOM) {
      const kept = [...readyRef.current].filter((id) => editingRef.current.has(id))
      if (kept.length < readyRef.current.size) setReady(new Set(kept))
    }
    drawScene()
  }, [drawScene])

  const requestFrame = useCallback((): void => {
    if (frameRef.current) return
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0
      applyViewNow()
    })
  }, [applyViewNow])

  const startMotion = useCallback((): void => {
    motionRef.current = true
    canvasRef.current?.classList.add('is-moving')
    window.clearTimeout(idleTimer.current)
  }, [])

  const scheduleHydration = useCallback((): void => {
    if (hydrationFrame.current) return
    hydrationFrame.current = requestAnimationFrame(() => {
      hydrationFrame.current = 0
      hydrateRef.current()
    })
  }, [])

  const hydrate = useCallback((): void => {
    // Navegando, nada novo é montado: os cartões atuais seguem o movimento e os
    // blocos simples cobrem o resto sem trocar nada na tela.
    if (motionRef.current || gesture.current) return
    const current = contentRef.current
    const { width, height } = sizeRef.current
    if (!current || !width || !height) return
    const view = viewRef.current
    const editingSet = editingRef.current
    const before = readyRef.current
    const next = new Set<string>()
    for (const item of current.items) if (editingSet.has(item.id)) next.add(item.id)
    let missing = false
    if (view.zoom >= DETAIL_ZOOM) {
      const zoom = view.zoom
      // O que já está na tela nunca vira bloco de novo: só sai quando some da tela.
      const onScreen = {
        x: (-view.x - 40) / zoom,
        y: (-view.y - 40) / zoom,
        width: (width + 80) / zoom,
        height: (height + 80) / zoom
      }
      for (const item of current.items) {
        if (before.has(item.id) && overlaps(onScreen, item)) next.add(item.id)
      }
      if (next.size < MAX_DETAILED) {
        const around = {
          x: (-view.x - MARGIN) / zoom,
          y: (-view.y - MARGIN) / zoom,
          width: (width + MARGIN * 2) / zoom,
          height: (height + MARGIN * 2) / zoom
        }
        const centerX = around.x + around.width / 2
        const centerY = around.y + around.height / 2
        const candidates: { item: BoardItem; distance: number }[] = []
        for (const item of current.items) {
          if (next.has(item.id) || !overlaps(around, item)) continue
          const dx = item.x + item.width / 2 - centerX
          const dy = item.y + item.height / 2 - centerY
          candidates.push({ item, distance: dx * dx + dy * dy })
        }
        candidates.sort((a, b) => a.distance - b.distance)
        let added = 0
        for (const candidate of candidates) {
          if (next.size >= MAX_DETAILED) break
          // Só os novos contam no lote; os já montados na margem continuam como estão.
          if (!before.has(candidate.item.id)) {
            if (added >= BATCH) {
              missing = true
              continue
            }
            added++
          }
          next.add(candidate.item.id)
        }
      }
    }
    if (!sameMembers(before, next)) setReady(next)
    if (missing) scheduleHydration()
  }, [scheduleHydration])

  const finishMotion = useCallback((): void => {
    window.clearTimeout(idleTimer.current)
    if (!motionRef.current) return
    motionRef.current = false
    canvasRef.current?.classList.remove('is-moving')
    canvasRef.current?.classList.remove('is-link-hover')
    hoverLinkRef.current = null
    scheduleHydration()
    requestFrame()
  }, [requestFrame, scheduleHydration])

  const settleMotion = useCallback(
    (delay = SETTLE_MS): void => {
      window.clearTimeout(idleTimer.current)
      if (delay <= 0) {
        finishMotion()
        return
      }
      idleTimer.current = window.setTimeout(() => {
        motionRef.current = false
        canvasRef.current?.classList.remove('is-moving')
        scheduleHydration()
        requestFrame()
      }, delay)
    },
    [finishMotion, requestFrame, scheduleHydration]
  )

  useEffect(
    () => () => {
      // Zera os ids: no StrictMode o efeito roda de novo e um id cancelado
      // deixado aqui travaria para sempre o próximo agendamento.
      if (frameRef.current) {
        cancelAnimationFrame(frameRef.current)
        frameRef.current = 0
      }
      if (hydrationFrame.current) {
        cancelAnimationFrame(hydrationFrame.current)
        hydrationFrame.current = 0
      }
      window.clearTimeout(idleTimer.current)
      idleTimer.current = undefined
      window.clearTimeout(ghostTimer.current)
      ghostTimer.current = undefined
      ghostRef.current.clear()
    },
    []
  )

  async function close(): Promise<void> {
    // Com falha na gravação o mural continua aberto, para nada se perder.
    if (await flush()) onClose()
  }

  async function goToTask(target: Task): Promise<void> {
    // Montando um modelo não se sai da tela para abrir uma tarefa.
    if (!taskId || !(await flush())) return
    onClose()
    window.dispatchEvent(
      new CustomEvent(OPEN_TASK_EVENT, {
        detail: { taskId: target.id, workspaceId: target.workspaceId }
      })
    )
  }

  function toBoard(clientX: number, clientY: number): Point {
    const rect = canvasRef.current!.getBoundingClientRect()
    const view = viewRef.current
    return {
      x: (clientX - rect.left - view.x) / view.zoom,
      y: (clientY - rect.top - view.y) / view.zoom
    }
  }

  function canvasCenter(): Point {
    const rect = canvasRef.current!.getBoundingClientRect()
    return toBoard(rect.left + rect.width / 2, rect.top + rect.height / 2)
  }

  /** Cria um bloco centrado no ponto informado. */
  function add(type: BoardItemType, at: Point, initial: CardPatch = {}): void {
    const id = crypto.randomUUID()
    setEditing((current) => new Set(current).add(id))
    change((current) => {
      if (current.items.length >= MAX_BOARD_ITEMS) return current
      const { width, height } = BOARD_TYPES[type]
      let x = Math.round(at.x - width / 2)
      let y = Math.round(at.y - height / 2)
      // Não empilha um bloco novo exatamente em cima de outro.
      while (current.items.some((item) => item.x === x && item.y === y)) {
        x += 24
        y += 24
      }
      const item: BoardItem = {
        id,
        type,
        x: clamp(x, -MAX_BOARD_COORDINATE, MAX_BOARD_COORDINATE),
        y: clamp(y, -MAX_BOARD_COORDINATE, MAX_BOARD_COORDINATE),
        width,
        height,
        color: null,
        label: '',
        title: '',
        text: '',
        url: '',
        entries: [],
        ...BOARD_TYPES[type].initial?.(),
        ...initial
      }
      return { ...current, items: [...current.items, item] }
    })
  }

  function setCardEditing(id: string, value: boolean): void {
    setEditing((current) => {
      const next = new Set(current)
      if (value) next.add(id)
      else next.delete(id)
      return next
    })
  }

  /** Ctrl+C (ou o botão): os blocos escolhidos vão para a área de transferência. */
  function copy(event: ClipboardEvent): void {
    const target = event.target as HTMLElement | null
    const clipboard = event.clipboardData
    if (!clipboard || target?.closest?.('input, textarea') || !content || !chosen.size) return
    const items = content.items.filter((item) => chosen.has(item.id))
    const links = content.links.filter((link) => chosen.has(link.from) && chosen.has(link.to))
    event.preventDefault()
    clipboard.setData(CLIPBOARD_TYPE, JSON.stringify({ items, links }))
    // Fora do mural, colar traz o texto dos blocos.
    clipboard.setData(
      'text/plain',
      items
        .map((item) => [item.title, item.text, item.url].filter(Boolean).join('\n'))
        .filter(Boolean)
        .join('\n\n')
    )
  }

  /** Cola uma cópia no ponteiro (ou no centro da tela), já selecionada. */
  function pasteBlocks(data: string): void {
    if (!content) return
    let copied: BoardContent
    try {
      copied = validateBoardContent(JSON.parse(data))
    } catch {
      return
    }
    if (
      !copied.items.length ||
      content.items.length + copied.items.length > MAX_BOARD_ITEMS ||
      content.links.length + copied.links.length > MAX_BOARD_LINKS
    )
      return
    const at = pointer.current ? toBoard(pointer.current.x, pointer.current.y) : canvasCenter()
    const left = Math.min(...copied.items.map((item) => item.x))
    const top = Math.min(...copied.items.map((item) => item.y))
    const ids = new Map(copied.items.map((item) => [item.id, crypto.randomUUID()]))
    const limit = (value: number): number =>
      clamp(value, -MAX_BOARD_COORDINATE, MAX_BOARD_COORDINATE)
    change((current) => ({
      items: [
        ...current.items,
        ...copied.items.map((item) => ({
          ...item,
          id: ids.get(item.id)!,
          x: limit(item.x - left + at.x),
          y: limit(item.y - top + at.y)
        }))
      ],
      links: [
        ...current.links,
        ...copied.links.map((link) => ({
          ...link,
          id: crypto.randomUUID(),
          from: ids.get(link.from)!,
          to: ids.get(link.to)!
        }))
      ]
    }))
    setChosen(new Set(ids.values()))
  }

  function paste(event: ClipboardEvent): void {
    const target = event.target as HTMLElement | null
    const clipboard = event.clipboardData
    if (!clipboard || target?.closest?.('input, textarea')) return
    const blocks = clipboard.getData(CLIPBOARD_TYPE)
    if (blocks) {
      event.preventDefault()
      return pasteBlocks(blocks)
    }
    const value = clipboard.getData('text/plain').trim()
    if (!value) return
    event.preventDefault()
    const url = isWebUrl(value) && value.length <= MAX_BOARD_URL_LENGTH ? value : ''
    if (url && youtubeVideoId(url)) add('youtube', canvasCenter(), { url })
    else if (url.startsWith('https://') && /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i.test(url))
      add('image', canvasCenter(), { url })
    else if (url) add('link', canvasCenter(), { url })
    else add('note', canvasCenter(), { text: value.slice(0, MAX_BOARD_TEXT_LENGTH) })
  }

  const patch = (id: string, values: CardPatch): void =>
    change((current) => ({
      ...current,
      items: current.items.map((item) => (item.id === id ? { ...item, ...values } : item))
    }))

  function remove(itemId: string | null, linkId?: string): void {
    erase(new Set(itemId ? [itemId] : []), linkId)
  }

  /** Apaga blocos (e as ligações deles) num passo só, que o "desfazer" devolve inteiro. */
  function erase(ids: ReadonlySet<string>, linkId?: string): void {
    if (!content) return
    const gone = {
      items: content.items.filter((item) => ids.has(item.id)),
      links: content.links.filter(
        (link) => link.id === linkId || ids.has(link.from) || ids.has(link.to)
      )
    }
    setRemoved((stack) => [...stack, gone])
    change((current) => ({
      items: current.items.filter((item) => !ids.has(item.id)),
      links: current.links.filter((link) => !gone.links.some((other) => other.id === link.id))
    }))
  }

  function eraseChosen(): void {
    erase(chosen)
    setChosen(new Set())
  }

  function undo(): void {
    const last = removed.at(-1)
    if (!last) return
    setRemoved((stack) => stack.slice(0, -1))
    change((current) => {
      const items = [...current.items, ...last.items]
      const links = last.links.filter(
        (link) =>
          items.some((item) => item.id === link.from) && items.some((item) => item.id === link.to)
      )
      return { items, links: [...current.links, ...links] }
    })
  }

  /** Cria a ligação; puxar de novo entre os mesmos blocos só troca os lados. */
  function connect(link: Omit<BoardLink, 'id'>): void {
    const { from, to } = link
    change((current) => {
      const same = (other: BoardLink): boolean =>
        (other.from === from && other.to === to) || (other.from === to && other.to === from)
      const previous = current.links.find(same)
      const style = { dashed: previous?.dashed, arrow: previous?.arrow }
      const others = current.links.filter((other) => !same(other))
      if (others.length >= MAX_BOARD_LINKS) return current
      return {
        ...current,
        links: [
          ...others,
          {
            id: crypto.randomUUID(),
            ...link,
            ...(style.dashed && { dashed: true }),
            ...(style.arrow && { arrow: style.arrow })
          }
        ]
      }
    })
  }

  function begin(event: React.PointerEvent, next: Gesture): void {
    if (event.button !== 0 && event.button !== 1) return
    event.stopPropagation()
    gesture.current = next
    if (next.kind === 'link') {
      pendingRef.current = {
        from: next.id,
        side: next.side,
        to: toBoard(event.clientX, event.clientY),
        over: null
      }
      setLinking(true)
      requestFrame()
    }
    if (next.kind === 'move') return
    canvasRef.current?.setPointerCapture(event.pointerId)
    setBusy(true)
  }

  function beginItem(event: React.PointerEvent, item: BoardItem, kind: 'move' | 'resize'): void {
    const origin = kind === 'move' ? { x: item.x, y: item.y } : { x: item.width, y: item.height }
    // Arrastar um dos escolhidos leva todos; mexer em outro bloco desfaz a seleção.
    const chosenNow = chosenRef.current
    const together = kind === 'move' && chosenNow.has(item.id)
    if (!chosenNow.has(item.id)) setChosen(new Set())
    const itemsList = contentRef.current?.items ?? []
    const groups = itemsList.filter(
      (other) =>
        other.type === 'group' && (other.id === item.id || (together && chosenNow.has(other.id)))
    )
    const carried =
      kind === 'move'
        ? itemsList
            .filter(
              (other) =>
                other.id !== item.id &&
                ((together && chosenNow.has(other.id)) ||
                  groups.some((group) => other.id !== group.id && contains(group, other)))
            )
            .map(({ id, x, y }) => ({ id, x, y }))
        : []
    const start = { x: event.clientX, y: event.clientY }
    begin(event, { kind, id: item.id, start, origin, carried })
  }

  function startOnItem(event: React.PointerEvent, item: BoardItem, kind: 'move' | 'resize'): void {
    // Só o botão esquerdo mexe nos blocos; o do meio serve para andar pelo mural.
    if (event.button !== 0) return
    // Campos e botões do cabeçalho continuam funcionando normalmente.
    const target = event.target as HTMLElement
    if (target.closest('a, button, input, textarea, .board-task-list')) return
    // Arrastar a barra de rolagem de um texto não move o bloco.
    if (target.scrollHeight > target.clientHeight && event.nativeEvent.offsetX > target.clientWidth)
      return
    event.preventDefault()
    beginItem(event, item, kind)
  }

  function itemAtBoard(point: Point, excludeId?: string): BoardItem | null {
    const cache = getSceneCache()
    if (!cache) return null
    for (let index = cache.ordered.length - 1; index >= 0; index--) {
      const item = cache.ordered[index]
      if (item.id === excludeId) continue
      if (
        point.x >= item.x &&
        point.x <= item.x + item.width &&
        point.y >= item.y &&
        point.y <= item.y + item.height
      )
        return item
    }
    return null
  }

  function setHoverLink(id: string | null): void {
    if (hoverLinkRef.current === id) return
    hoverLinkRef.current = id
    canvasRef.current?.classList.toggle('is-link-hover', id !== null)
    requestFrame()
  }

  function move(event: React.PointerEvent): void {
    const active = gesture.current
    if (!active) {
      // Sem gesto: só descobre se o ponteiro está sobre uma ligação, para o cursor.
      if (event.target === canvasRef.current) {
        const cache = getSceneCache()
        let id: string | null = null
        if (cache && cache.geometry.length) {
          const point = toBoard(event.clientX, event.clientY)
          if (!itemAtBoard(point))
            id = linkAt(cache.geometry, point.x, point.y, viewRef.current.zoom)
        }
        setHoverLink(id)
      } else setHoverLink(null)
      return
    }
    // Soltou fora do quadro antes de haver captura.
    if (!event.buttons) return end(event)
    if (active.kind === 'link') {
      const point = toBoard(event.clientX, event.clientY)
      const overItem = itemAtBoard(point, active.id)
      const over = overItem?.id ?? null
      const previous = pendingRef.current
      pendingRef.current = { from: active.id, side: active.side, to: point, over }
      if (previous?.over !== over) setPendingOver(over)
      requestFrame()
      return
    }
    if (active.kind === 'select') {
      // Um clique, com o tremor normal da mão, não é uma seleção.
      if (Math.hypot(event.clientX - active.start.x, event.clientY - active.start.y) < 4) return
      const to = toBoard(event.clientX, event.clientY)
      const box = {
        x: Math.min(active.from.x, to.x),
        y: Math.min(active.from.y, to.y),
        width: Math.abs(to.x - active.from.x),
        height: Math.abs(to.y - active.from.y)
      }
      const view = viewRef.current
      const areaElement = selectionAreaRef.current
      if (areaElement) {
        areaElement.classList.add('is-active')
        areaElement.style.left = `${box.x * view.zoom + view.x}px`
        areaElement.style.top = `${box.y * view.zoom + view.y}px`
        areaElement.style.width = `${box.width * view.zoom}px`
        areaElement.style.height = `${box.height * view.zoom}px`
      }
      if (!selectingRef.current) {
        selectingRef.current = true
        setSelecting(true)
      }
      const nextChosen = new Set<string>()
      for (const item of contentRef.current?.items ?? []) {
        // A moldura de grupo só entra inteira, para dar para escolher dentro dela.
        if (item.type === 'group' ? contains(box, item) : overlaps(box, item))
          nextChosen.add(item.id)
      }
      setChosen((current) => (sameMembers(current, nextChosen) ? current : nextChosen))
      return
    }
    const dx = event.clientX - active.start.x
    const dy = event.clientY - active.start.y
    const { origin } = active
    if (active.kind === 'move' && !canvasRef.current?.hasPointerCapture(event.pointerId)) {
      if (Math.hypot(dx, dy) < 4) return
      canvasRef.current?.setPointerCapture(event.pointerId)
      setBusy(true)
    }
    if (active.kind === 'pan') {
      viewRef.current = {
        zoom: viewRef.current.zoom,
        x: origin.x + dx,
        y: origin.y + dy
      }
      startMotion()
      requestFrame()
      return
    }
    const zoom = viewRef.current.zoom
    if (active.kind === 'move') {
      const moved = new Map(
        [{ id: active.id, ...origin }, ...active.carried].map((from) => [from.id, from])
      )
      const limit = (value: number): number =>
        clamp(value, -MAX_BOARD_COORDINATE, MAX_BOARD_COORDINATE)
      change((current) => ({
        ...current,
        items: current.items.map((item) => {
          const from = moved.get(item.id)
          if (!from) return item
          return {
            ...item,
            x: limit(from.x + dx / zoom),
            y: limit(from.y + dy / zoom)
          }
        })
      }))
    } else {
      // A linha de tarefa tem altura própria: só a largura muda.
      const row =
        contentRef.current?.items.find((item) => item.id === active.id)?.type === 'taskref'
      patch(active.id, {
        width: clamp(origin.x + dx / zoom, row ? 260 : MIN_BOARD_ITEM_WIDTH, MAX_BOARD_ITEM_SIZE),
        ...(!row && {
          height: clamp(origin.y + dy / zoom, MIN_BOARD_ITEM_HEIGHT, MAX_BOARD_ITEM_SIZE)
        })
      })
    }
  }

  function end(event: React.PointerEvent): void {
    const active = gesture.current
    gesture.current = null
    setBusy(false)
    if (selectingRef.current) {
      selectingRef.current = false
      setSelecting(false)
    }
    selectionAreaRef.current?.classList.remove('is-active')
    if (active?.kind === 'link' || pendingRef.current) {
      pendingRef.current = null
      setPendingOver(null)
      setLinking(false)
      requestFrame()
      if (active?.kind === 'link') {
        const point = toBoard(event.clientX, event.clientY)
        const item = itemAtBoard(point, active.id)
        if (item) {
          const toSide = nearestSide(item, point)
          connect({ from: active.id, to: item.id, fromSide: active.side, toSide })
        }
      }
    }
    if (active?.kind === 'pan') finishMotion()
    else if (active) {
      if (active.kind === 'move' || active.kind === 'resize') requestFrame()
      scheduleHydration()
    }
  }

  const zoomAt = useCallback(
    (factor: number, clientX?: number, clientY?: number): void => {
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const px = (clientX ?? rect.left + rect.width / 2) - rect.left
      const py = (clientY ?? rect.top + rect.height / 2) - rect.top
      const current = viewRef.current
      const zoom = clamp(current.zoom * factor, MIN_ZOOM, MAX_ZOOM)
      const ratio = zoom / current.zoom
      viewRef.current = {
        zoom,
        x: px - (px - current.x) * ratio,
        y: py - (py - current.y) * ratio
      }
      startMotion()
      requestFrame()
      settleMotion()
    },
    [requestFrame, settleMotion, startMotion]
  )

  const jumpToView = useCallback(
    (next: BoardView): void => {
      window.clearTimeout(idleTimer.current)
      motionRef.current = false
      canvasRef.current?.classList.remove('is-moving')
      viewRef.current = next
      applyViewNow()
      scheduleHydration()
    },
    [applyViewNow, scheduleHydration]
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ width, height })
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  // Copiar e colar ficam no documento: o evento `copy` nasce no body mesmo com o
  // foco dentro do quadro, fora da árvore React da janela.
  useEffect(() => {
    const onCopy = (event: ClipboardEvent): void => {
      if (isTopBoard(rootRef.current)) clipboardRef.current.copy(event)
    }
    const onPaste = (event: ClipboardEvent): void => {
      if (isTopBoard(rootRef.current)) clipboardRef.current.paste(event)
    }
    document.addEventListener('copy', onCopy)
    document.addEventListener('paste', onPaste)
    return () => {
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('paste', onPaste)
    }
  }, [])

  // A roda precisa de um ouvinte não passivo para o zoom não rolar a página.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const wheel = (event: WheelEvent): void => {
      const field = (event.target as HTMLElement).closest(
        'textarea, .board-checklist, .board-card-copy, .board-scroll'
      )
      if (!event.ctrlKey && field && field.scrollHeight > field.clientHeight) return
      event.preventDefault()
      if (event.ctrlKey) {
        zoomAt(Math.exp(-event.deltaY / 300), event.clientX, event.clientY)
        return
      }
      const current = viewRef.current
      viewRef.current = {
        zoom: current.zoom,
        x: current.x - (event.shiftKey ? event.deltaY : event.deltaX),
        y: current.y - (event.shiftKey ? 0 : event.deltaY)
      }
      startMotion()
      requestFrame()
      settleMotion()
    }
    canvas.addEventListener('wheel', wheel, { passive: false })
    return () => canvas.removeEventListener('wheel', wheel)
  }, [requestFrame, settleMotion, startMotion, zoomAt])

  const items = content?.items ?? []

  const actions = useRef({
    goToTask,
    setCardEditing,
    patch,
    remove,
    startOnItem,
    begin
  })
  useLayoutEffect(() => {
    const previousReady = readyRef.current
    contentRef.current = content
    readyRef.current = ready
    editingRef.current = editing
    chosenRef.current = chosen
    selectedRef.current = selected
    paletteRef.current = palette
    sizeRef.current = size
    hydrateRef.current = hydrate
    clipboardRef.current = { copy, paste }
    actions.current = { goToTask, setCardEditing, patch, remove, startOnItem, begin }
    if (ready !== previousReady && content) {
      const added = new Set<string>()
      for (const id of ready) if (!previousReady.has(id)) added.add(id)
      for (const id of [...ghostRef.current]) if (!ready.has(id)) ghostRef.current.delete(id)
      if (added.size) {
        // O bloco do canvas fica embaixo enquanto o cartão aparece por cima.
        for (const item of content.items) {
          if (added.has(item.id) && hasOpaqueCard(item.type)) ghostRef.current.add(item.id)
        }
        if (ghostRef.current.size) {
          window.clearTimeout(ghostTimer.current)
          ghostTimer.current = window.setTimeout(() => {
            ghostRef.current.clear()
            ghostTimer.current = undefined
            requestFrame()
          }, REVEAL_MS)
        }
      }
    }
    applyViewNow()
    if (!motionRef.current && !gesture.current) scheduleHydration()
  })

  const cards = useMemo(
    () =>
      orderedItems(content?.items ?? []).flatMap((item) => {
        if (!ready.has(item.id) && !editing.has(item.id)) return []
        return [
          <Card
            key={item.id}
            item={item}
            taskId={taskId}
            onOpenTask={setOpenedTask}
            onGoToTask={(target) => void actions.current.goToTask(target)}
            editing={editing.has(item.id)}
            onEditingChange={(value) => actions.current.setCardEditing(item.id, value)}
            linkTarget={pendingOver === item.id}
            selected={chosen.has(item.id)}
            onChange={(values) => actions.current.patch(item.id, values)}
            onRemove={() => actions.current.remove(item.id)}
            onMoveStart={(event) => actions.current.startOnItem(event, item, 'move')}
            onResizeStart={(event) => actions.current.startOnItem(event, item, 'resize')}
            onLinkStart={(event, side) => {
              if (event.button !== 0) return
              event.preventDefault()
              actions.current.begin(event, { kind: 'link', id: item.id, side })
            }}
          />
        ]
      }),
    [content, editing, pendingOver, chosen, taskId, ready]
  )

  const board = createPortal(
    <div
      className={`task-board${taskId ? '' : ' over-modal'}${busy ? ' is-busy' : ''}${linking ? ' is-linking' : ''}`}
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={tr('taskBoard.muralDe', { title })}
      tabIndex={-1}
      onKeyDown={(event) => {
        event.stopPropagation()
        const field = (event.target as HTMLElement).closest<HTMLElement>('input, textarea')
        if (!field && chosen.size && (event.key === 'Delete' || event.key === 'Backspace')) {
          event.preventDefault()
          eraseChosen()
        } else if (!field && chosen.size && event.key === 'Escape') {
          event.preventDefault()
          setChosen(new Set())
        } else if (event.key === 'Escape') {
          event.preventDefault()
          // O primeiro Esc só sai do campo; o segundo fecha o mural.
          if (field) rootRef.current?.focus()
          else void close()
        } else if (!field && (event.ctrlKey || event.metaKey) && event.key === 'z') {
          event.preventDefault()
          undo()
        }
      }}
    >
      <header className="task-board-header">
        <Button variant="secondary" type="button" data-sound="back" onClick={() => void close()}>
          <ArrowLeft size={14} aria-hidden="true" /> {tr('taskBoard.voltar')}
        </Button>
        <div className="task-board-title">
          <p className="eyebrow">
            {taskId ? tr('taskBoard.muralDaTarefa') : tr('taskBoard.muralInicial')}
          </p>
          <h2>{title}</h2>
        </div>
        <span className={`task-board-status ${status}`} role="status">
          {status === 'saved'
            ? tr('taskBoard.salvo')
            : status === 'saving'
              ? tr('taskBoard.salvando')
              : tr('taskBoard.naoSalvo')}
        </span>
        {removed.length > 0 && (
          <Button variant="ghost" type="button" onClick={undo}>
            <Undo2 size={14} aria-hidden="true" /> {tr('taskBoard.desfazerExclusao')}
          </Button>
        )}
        <div className="task-board-zoom" role="group" aria-label="Zoom">
          <button
            type="button"
            aria-label={tr('taskBoard.diminuirZoom')}
            onClick={() => zoomAt(1 / 1.2)}
          >
            <Minus size={14} />
          </button>
          <span ref={zoomLabelRef}>100%</span>
          <button
            type="button"
            aria-label={tr('taskBoard.aumentarZoom')}
            onClick={() => zoomAt(1.2)}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            aria-label={tr('taskBoard.enquadrarTudo')}
            title={tr('taskBoard.enquadrarTudo')}
            onClick={() => jumpToView(fit(items, canvasRef.current!.getBoundingClientRect()))}
          >
            <Maximize size={14} />
          </button>
        </div>
      </header>
      {error && (
        <div className="task-board-error" role="alert">
          <span>{error}</span>
          <Button variant="outline" type="button" onClick={() => void (content ? flush() : load())}>
            {tr('taskBoard.tentarNovamente')}
          </Button>
          {status === 'error' && (
            <Button variant="ghost" type="button" onClick={onClose}>
              {tr('taskBoard.fecharSemSalvar')}
            </Button>
          )}
        </div>
      )}
      <div className="task-board-main">
        <nav className="task-board-rail" aria-label={tr('taskBoard.adicionarAoMural')}>
          {BOARD_ITEM_TYPES.map((type) => {
            const { label, icon: Icon } = BOARD_TYPES[type]
            return (
              <button
                key={type}
                type="button"
                draggable
                disabled={!content || items.length >= MAX_BOARD_ITEMS}
                title={tr('taskBoard.adicionarCliqueOuArraste', { v: label.toLowerCase() })}
                onClick={() => add(type, canvasCenter())}
                onDragStart={(event) => event.dataTransfer.setData(DRAG_TYPE, type)}
              >
                <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>
        <div
          className="task-board-canvas"
          ref={canvasRef}
          onPointerDown={(event) => {
            // Menus suspensos dos blocos ficam fora do quadro na tela: não são o fundo.
            if (!event.currentTarget.contains(event.target as Node)) return
            const target = event.target as HTMLElement
            if (target.closest('[data-board-item]') && event.button !== 1) return
            rootRef.current?.focus()
            event.preventDefault()
            const start = { x: event.clientX, y: event.clientY }
            // Botão do meio anda pelo mural; o esquerdo, no fundo, seleciona uma área.
            if (event.button === 1) {
              begin(event, {
                kind: 'pan',
                start,
                origin: { x: viewRef.current.x, y: viewRef.current.y }
              })
              return
            }
            if (event.button !== 0) return
            const point = toBoard(start.x, start.y)
            // Blocos ficam por cima das ligações, como os cartões por cima do SVG.
            const hit = itemAtBoard(point)
            if (hit) {
              // Bloco ainda desenhado no canvas: monta o cartão e já começa a arrastar.
              if (viewRef.current.zoom >= DETAIL_ZOOM)
                setReady((current) => {
                  if (current.has(hit.id)) return current
                  const next = new Set(current)
                  next.add(hit.id)
                  return next
                })
              beginItem(event, hit, 'move')
              return
            }
            const cache = getSceneCache()
            const linkId = cache
              ? linkAt(cache.geometry, point.x, point.y, viewRef.current.zoom)
              : null
            if (linkId) {
              setSelected({ id: linkId, at: point })
              return
            }
            setChosen(new Set())
            begin(event, { kind: 'select', start, from: point })
          }}
          onPointerMove={(event) => {
            pointer.current = { x: event.clientX, y: event.clientY }
            move(event)
          }}
          onPointerLeave={() => {
            pointer.current = null
            setHoverLink(null)
          }}
          onPointerUp={end}
          onPointerCancel={end}
          onDoubleClick={(event) => {
            const target = event.target as HTMLElement
            if (
              target.closest('[data-board-item]') &&
              !target.matches('.board-card-group, .board-card-group > .board-card-body')
            )
              return
            if (target === canvasRef.current) {
              const point = toBoard(event.clientX, event.clientY)
              const cache = getSceneCache()
              if (cache && linkAt(cache.geometry, point.x, point.y, viewRef.current.zoom)) return
              if (itemAtBoard(point)) return
              add('note', point)
            }
          }}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes(DRAG_TYPE)) event.preventDefault()
          }}
          onDrop={(event) => {
            const type = event.dataTransfer.getData(DRAG_TYPE) as BoardItemType
            if (!BOARD_ITEM_TYPES.includes(type)) return
            event.preventDefault()
            add(type, toBoard(event.clientX, event.clientY))
          }}
        >
          {/* Os pontinhos andam numa camada própria, sem repintar o quadro. */}
          <div className="task-board-grid" ref={gridRef} />
          <canvas className="task-board-scene" ref={canvasLayerRef} aria-hidden="true" />
          <div className="task-board-world" ref={worldRef}>
            {cards}
          </div>
          {content && selected && (
            <div className="board-link-anchor" ref={linkMenuRef}>
              <LinkMenu
                link={content.links.find((link) => link.id === selected.id)}
                position={{ x: 0, y: 0 }}
                onChange={(next) =>
                  change((current) => ({
                    ...current,
                    links: current.links.map((link) => (link.id === next.id ? next : link))
                  }))
                }
                onRemove={() => {
                  remove(null, selected.id)
                  setSelected(null)
                }}
                onClose={() => setSelected(null)}
              />
            </div>
          )}
          {items.length > 0 && size.width > 0 && (
            <Minimap
              ref={minimapRef}
              items={items}
              palette={palette}
              onNavigate={(x, y) => {
                const zoom = viewRef.current.zoom
                const { width, height } = sizeRef.current
                viewRef.current = {
                  zoom,
                  x: width / 2 - x * zoom,
                  y: height / 2 - y * zoom
                }
                startMotion()
                requestFrame()
                settleMotion(160)
              }}
            />
          )}
          {content && !items.length && (
            <p className="task-board-empty">{tr('taskBoard.arrasteUmBlocoDaBarra')}</p>
          )}
          {!content && !error && (
            <p className="task-board-empty">{tr('taskBoard.carregandoMural')}</p>
          )}
          <div className="board-selection-area" ref={selectionAreaRef} />
          {!selecting && chosen.size > 0 && (
            <div
              className="board-selection-bar"
              role="toolbar"
              aria-label={tr('taskBoard.blocosSelecionados')}
              onPointerDown={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
            >
              <span>
                {chosen.size === 1
                  ? '1 selecionado'
                  : tr('taskBoard.selecionados', { size: chosen.size })}
              </span>
              <button
                type="button"
                className="board-selection-copy"
                title={tr('taskBoard.copiarCtrlCColeCom')}
                onClick={() => {
                  // O evento copy nasce no elemento focado; o quadro precisa ser o alvo.
                  rootRef.current?.focus()
                  document.execCommand('copy')
                }}
              >
                <Copy size={13} /> {tr('taskBoard.copiar')}
              </button>
              <button type="button" data-sound="delete" onClick={eraseChosen}>
                <Trash2 size={13} /> {tr('taskBoard.apagar')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
  return (
    <>
      {board}
      {openedTask && <TaskBoard task={openedTask} onClose={() => setOpenedTask(null)} />}
    </>
  )
}

/** Centraliza os blocos na área visível, sem ampliar além de 100%. */
function fit(items: BoardItem[], rect: DOMRect): BoardView {
  if (!items.length) return { x: rect.width / 2, y: rect.height / 2, zoom: 1 }
  const left = Math.min(...items.map((item) => item.x))
  const top = Math.min(...items.map((item) => item.y))
  const width = Math.max(...items.map((item) => item.x + item.width)) - left
  const height = Math.max(...items.map((item) => item.y + item.height)) - top
  const zoom = clamp(Math.min((rect.width - 80) / width, (rect.height - 80) / height), MIN_ZOOM, 1)
  return {
    zoom,
    x: (rect.width - width * zoom) / 2 - left * zoom,
    y: (rect.height - height * zoom) / 2 - top * zoom
  }
}
