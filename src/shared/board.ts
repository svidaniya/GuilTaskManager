import { ApiError } from './apiError'
import { tr } from './i18n'

/** Mural de uma tarefa: blocos soltos num espaço livre e ligações entre eles. */

export const BOARD_ITEM_TYPES = [
  'note',
  'checklist',
  'link',
  'image',
  'youtube',
  'code',
  'quote',
  'table',
  'progress',
  'date',
  'timer',
  'group',
  'text',
  'flashcard',
  'taskref'
] as const
export type BoardItemType = (typeof BOARD_ITEM_TYPES)[number]

export const BOARD_COLORS = ['purple', 'blue', 'green', 'yellow', 'red', 'pink'] as const
export type BoardColor = (typeof BOARD_COLORS)[number]

export const BOARD_SIDES = ['top', 'right', 'bottom', 'left'] as const
export type BoardSide = (typeof BOARD_SIDES)[number]

export const MAX_BOARD_ITEMS = 5000
export const MAX_BOARD_LINKS = 10000
export const MAX_BOARD_ENTRIES = 50
export const MAX_BOARD_TITLE_LENGTH = 200
export const MAX_BOARD_LABEL_LENGTH = 40
export const MAX_BOARD_TEXT_LENGTH = 5000
export const MAX_BOARD_URL_LENGTH = 2048
export const MIN_BOARD_ITEM_WIDTH = 180
export const MIN_BOARD_ITEM_HEIGHT = 100
export const MAX_BOARD_ITEM_SIZE = 2000
export const MAX_BOARD_COORDINATE = 100_000
export const MAX_BOARD_ROWS = 20
export const MAX_BOARD_COLUMNS = 8
export const MAX_BOARD_COUNT = 1_000_000

export interface BoardEntry {
  id: string
  text: string
  done: boolean
}

export interface BoardItem {
  id: string
  type: BoardItemType
  x: number
  y: number
  width: number
  height: number
  color: BoardColor | null
  /** Etiqueta curta exibida no bloco. */
  label: string
  title: string
  text: string
  /** Endereço de link, imagem ou vídeo; vazio nos demais tipos. */
  url: string
  entries: BoardEntry[]
  // Campos usados só por alguns tipos de bloco.
  /** Progresso atual. */
  value?: number
  total?: number
  /** Prazo no formato AAAA-MM-DD; vazio enquanto não escolhido. */
  date?: string
  answer?: string
  /** Tamanho da letra do texto solto, de 0 (pequeno) a 3 (enorme). */
  size?: number
  rows?: string[][]
  /** Tarefa apontada pelo atalho; vazio enquanto não escolhida. */
  ref?: string
}

export interface BoardLink {
  id: string
  from: string
  to: string
  /** Lados em que a linha sai e chega; sem eles, valem os lados que se encaram. */
  fromSide?: BoardSide
  toSide?: BoardSide
  dashed?: boolean
  /** Ponta de seta no destino ou nas duas extremidades. */
  arrow?: 'end' | 'both'
}

export interface BoardContent {
  items: BoardItem[]
  links: BoardLink[]
}

export function emptyBoard(): BoardContent {
  return { items: [], links: [] }
}

export function isWebUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

/** Identificador do vídeo em qualquer formato comum de endereço do YouTube. */
export function youtubeVideoId(value: string): string | null {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const [first, second] = url.pathname.split('/').filter(Boolean)
  let id: string | null | undefined = null
  if (host === 'youtu.be') id = first
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (first === 'watch') id = url.searchParams.get('v')
    else if (first === 'shorts' || first === 'embed' || first === 'live') id = second
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null
}

function invalid(message: string): never {
  throw new ApiError(400, 'VALIDATION_ERROR', message)
}

function record(value: unknown, keys: readonly string[], where: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    invalid(tr('board.invalido', { where }))
  for (const key of Object.keys(value))
    if (!keys.includes(key)) invalid(tr('profileValidation.campoNaoPermitidoEm', { where, key }))
  return value as Record<string, unknown>
}

function list(value: unknown, max: number, where: string): unknown[] {
  if (!Array.isArray(value)) invalid(tr('board.deveSerUmaLista', { where }))
  if (value.length > max) invalid(tr('board.aceitaNoMaximoItens', { where, max }))
  return value
}

function text(value: unknown, max: number, where: string): string {
  if (typeof value !== 'string' || value.length > max) invalid(tr('board.eInvalido', { where }))
  return value
}

function id(value: unknown, seen: Set<string>, where: string): string {
  if (typeof value !== 'string' || !/^[\w-]{1,64}$/.test(value) || seen.has(value))
    invalid(tr('board.identificadorInvalidoOuRepetidoEm', { where }))
  seen.add(value)
  return value
}

function measure(value: unknown, min: number, max: number, where: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    invalid(tr('board.eInvalido', { where }))
  return Math.round(value)
}

const ITEM_KEYS = [
  'id',
  'type',
  'x',
  'y',
  'width',
  'height',
  'color',
  'label',
  'title',
  'text',
  'url',
  'entries',
  'value',
  'total',
  'date',
  'answer',
  'size',
  'rows',
  'ref'
] as const

function extras(item: Record<string, unknown>): Partial<BoardItem> {
  const result: Partial<BoardItem> = {}
  if (item.value !== undefined)
    result.value = measure(item.value, 0, MAX_BOARD_COUNT, tr('board.oValorDoBloco'))
  if (item.total !== undefined)
    result.total = measure(item.total, 1, MAX_BOARD_COUNT, tr('board.oTotalDoBloco'))
  if (item.date !== undefined) {
    const date = text(item.date, 10, tr('board.aDataDoBloco'))
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) invalid(tr('board.aDataDoBlocoE'))
    result.date = date
  }
  if (item.size !== undefined) result.size = measure(item.size, 0, 3, tr('board.oTamanhoDoTexto'))
  if (item.answer !== undefined)
    result.answer = text(item.answer, MAX_BOARD_TEXT_LENGTH, tr('board.aRespostaDoBloco'))
  if (item.rows !== undefined)
    result.rows = list(item.rows, MAX_BOARD_ROWS, 'A tabela').map((row) =>
      list(row, MAX_BOARD_COLUMNS, tr('board.aLinhaDaTabela')).map((cell) =>
        text(cell, MAX_BOARD_TITLE_LENGTH, tr('board.aCelulaDaTabela'))
      )
    )
  if (item.ref !== undefined) result.ref = text(item.ref, 64, tr('board.aTarefaDoAtalho'))
  return result
}

export function validateBoardContent(value: unknown): BoardContent {
  const content = record(value, ['items', 'links'], tr('board.mural'))
  const itemIds = new Set<string>()
  // O antigo bloco de seta virou um estilo de ligação; blocos já salvos são descartados.
  const dropped = new Set<unknown>()
  const rawItems = list(content.items, MAX_BOARD_ITEMS, 'O mural').filter((raw) => {
    const item = raw as { id?: unknown; type?: unknown } | null
    if (item?.type !== 'arrow') return true
    dropped.add(item.id)
    return false
  })
  const items = rawItems.map((raw): BoardItem => {
    const item = record(raw, ITEM_KEYS, tr('board.blocoDoMural'))
    if (!BOARD_ITEM_TYPES.includes(item.type as BoardItemType))
      invalid(tr('board.tipoDeBlocoInvalido'))
    if (item.color !== null && !BOARD_COLORS.includes(item.color as BoardColor))
      invalid(tr('board.corDeBlocoInvalida'))
    const url = text(item.url, MAX_BOARD_URL_LENGTH, tr('board.oEnderecoDoBloco'))
    if (url && !isWebUrl(url)) invalid(tr('board.oEnderecoDeveComecarCom'))
    const entryIds = new Set<string>()
    return {
      id: id(item.id, itemIds, tr('board.blocoDoMural2')),
      type: item.type as BoardItemType,
      x: measure(item.x, -MAX_BOARD_COORDINATE, MAX_BOARD_COORDINATE, tr('board.aPosicaoDoBloco')),
      y: measure(item.y, -MAX_BOARD_COORDINATE, MAX_BOARD_COORDINATE, tr('board.aPosicaoDoBloco')),
      width: measure(
        item.width,
        MIN_BOARD_ITEM_WIDTH,
        MAX_BOARD_ITEM_SIZE,
        tr('board.aLarguraDoBloco')
      ),
      height: measure(
        item.height,
        MIN_BOARD_ITEM_HEIGHT,
        MAX_BOARD_ITEM_SIZE,
        tr('board.aAlturaDoBloco')
      ),
      color: item.color as BoardColor | null,
      label: text(item.label, MAX_BOARD_LABEL_LENGTH, tr('board.aEtiquetaDoBloco')),
      title: text(item.title, MAX_BOARD_TITLE_LENGTH, tr('board.oTituloDoBloco')),
      text: text(item.text, MAX_BOARD_TEXT_LENGTH, tr('board.oTextoDoBloco')),
      url,
      ...extras(item),
      entries: list(item.entries, MAX_BOARD_ENTRIES, tr('board.aListaDoBloco')).map((rawEntry) => {
        const entry = record(rawEntry, ['id', 'text', 'done'], tr('boardCard.itemDaLista'))
        if (typeof entry.done !== 'boolean') invalid(tr('board.itemDaListaInvalido'))
        return {
          id: id(entry.id, entryIds, tr('board.itemDaLista')),
          text: text(entry.text, MAX_BOARD_TITLE_LENGTH, tr('board.oItemDaLista')),
          done: entry.done
        }
      })
    }
  })
  const linkIds = new Set<string>()
  const pairs = new Set<string>()
  const rawLinks = list(content.links, MAX_BOARD_LINKS, tr('board.asLigacoes')).filter((raw) => {
    const link = raw as { from?: unknown; to?: unknown } | null
    return !dropped.has(link?.from) && !dropped.has(link?.to)
  })
  const links = rawLinks.map((raw): BoardLink => {
    const link = record(
      raw,
      ['id', 'from', 'to', 'fromSide', 'toSide', 'dashed', 'arrow'],
      tr('board.ligacaoDoMural')
    )
    const from = String(link.from)
    const to = String(link.to)
    if (from === to || !itemIds.has(from) || !itemIds.has(to))
      invalid(tr('board.umaLigacaoApontaParaUm'))
    const pair = [from, to].sort().join('/')
    if (pairs.has(pair)) invalid(tr('board.doisBlocosSoPodemTer'))
    pairs.add(pair)
    const sides: Pick<BoardLink, 'fromSide' | 'toSide' | 'dashed' | 'arrow'> = {}
    if (link.dashed !== undefined) {
      if (typeof link.dashed !== 'boolean') invalid(tr('board.estiloDeLigacaoInvalido'))
      sides.dashed = link.dashed
    }
    if (link.arrow !== undefined) {
      if (link.arrow !== 'end' && link.arrow !== 'both') invalid(tr('board.setaDeLigacaoInvalida'))
      sides.arrow = link.arrow
    }
    for (const key of ['fromSide', 'toSide'] as const) {
      if (link[key] === undefined) continue
      if (!BOARD_SIDES.includes(link[key] as BoardSide)) invalid(tr('board.ladoDeLigacaoInvalido'))
      sides[key] = link[key] as BoardSide
    }
    return { id: id(link.id, linkIds, tr('board.ligacaoDoMural2')), from, to, ...sides }
  })
  return { items, links }
}
