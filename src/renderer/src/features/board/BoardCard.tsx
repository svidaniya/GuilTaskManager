import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ExternalLink,
  Palette,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
  ArrowUpRight,
  Globe
} from 'lucide-react'
import {
  BOARD_COLORS,
  BOARD_SIDES,
  MAX_BOARD_ENTRIES,
  MAX_BOARD_LABEL_LENGTH,
  MAX_BOARD_TEXT_LENGTH,
  MAX_BOARD_TITLE_LENGTH,
  MAX_BOARD_URL_LENGTH,
  isWebUrl,
  youtubeVideoId,
  type BoardItem,
  type BoardSide
} from '../../../../shared/board'
import { BOARD_TYPES } from './boardTypes'
import { DateBody, Flashcard, Progress, TableBody, TimerBody } from './blocks'
import { TaskBlock } from './TaskBlock'
import { MarkdownPreview } from '../tasks/MarkdownDescription'
import type { Task } from '../../../../shared/task'
import { tr } from '../../../../shared/i18n'

const SIDE_NAMES = {
  top: tr('boardCard.porCima'),
  right: tr('boardCard.pelaDireita'),
  bottom: tr('boardCard.porBaixo'),
  left: tr('boardCard.pelaEsquerda')
}

const TEXT_SIZES = [
  tr('boardCard.pequeno'),
  tr('boardCard.medio'),
  tr('boardCard.grande'),
  tr('boardCard.enorme')
]

const GROWS = new Set(['progress', 'date', 'timer'])

const COLOR_NAMES = {
  purple: tr('boardCard.roxo'),
  blue: tr('boardCard.azul'),
  green: tr('boardCard.verde'),
  yellow: tr('boardCard.amarelo'),
  red: tr('boardCard.vermelho'),
  pink: tr('boardCard.rosa')
}

export type CardPatch = Partial<Omit<BoardItem, 'id' | 'type'>>

export function BoardCard({
  item,
  editing,
  linkTarget,
  selected,
  onEditingChange,
  onChange,
  onRemove,
  onMoveStart,
  onResizeStart,
  onLinkStart,
  taskId,
  onOpenTask,
  onGoToTask
}: {
  /** Tarefa dona do mural. */
  taskId: string
  onOpenTask: (task: Task) => void
  onGoToTask: (task: Task) => void
  item: BoardItem
  /** Fora da edição o bloco é só leitura e arrastável por inteiro. */
  editing: boolean
  onEditingChange: (editing: boolean) => void
  /** Há uma ligação sendo puxada em direção a este bloco. */
  linkTarget: boolean
  selected: boolean
  onChange: (patch: CardPatch) => void
  onRemove: () => void
  onMoveStart: (event: React.PointerEvent) => void
  onResizeStart: (event: React.PointerEvent) => void
  onLinkStart: (event: React.PointerEvent, side: BoardSide) => void
}): React.JSX.Element {
  const [picking, setPicking] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const pickerButtonRef = useRef<HTMLButtonElement>(null)

  // Fase de captura: o quadro interrompe a propagação ao começar um arraste.
  useEffect(() => {
    if (!picking) return
    const dismiss = (event: PointerEvent): void => {
      const target = event.target as Node
      if (pickerRef.current?.contains(target) || pickerButtonRef.current?.contains(target)) return
      setPicking(false)
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => document.removeEventListener('pointerdown', dismiss, true)
  }, [picking])
  const { label, icon: Icon } = BOARD_TYPES[item.type]
  // A tarefa só é mostrada: o bloco não tem modo de edição.
  if (item.type === 'taskref') editing = false
  return (
    <article
      className={`board-card board-card-${item.type}${editing ? ' editing' : ''}${linkTarget ? ' link-target' : ''}${selected ? ' selected' : ''}`}
      data-board-item={item.id}
      data-color={item.color ?? undefined}
      data-size={item.type === 'text' ? (item.size ?? 1) : undefined}
      style={{
        left: item.x,
        top: item.y,
        width: item.width,
        // Blocos de controles fixos crescem para nada vazar para fora.
        [GROWS.has(item.type) ? 'minHeight' : 'height']: item.height
      }}
      aria-label={item.title || label}
      onPointerDown={editing ? undefined : onMoveStart}
    >
      <header className="board-card-header" onPointerDown={editing ? onMoveStart : undefined}>
        <Icon size={13} aria-hidden="true" />
        {editing ? (
          <>
            <input
              className="board-card-title"
              aria-label={tr('boardCard.tituloDoBloco')}
              placeholder={label}
              maxLength={MAX_BOARD_TITLE_LENGTH}
              value={item.title}
              onChange={(event) => onChange({ title: event.target.value })}
            />
            <button
              ref={pickerButtonRef}
              type="button"
              aria-label={tr('boardCard.corEEtiqueta')}
              title={tr('boardCard.corEEtiqueta')}
              aria-expanded={picking}
              onClick={() => setPicking((open) => !open)}
            >
              <Palette size={13} />
            </button>
            <button
              type="button"
              aria-label={tr('boardCard.salvarBloco')}
              title={tr('boardCard.salvar')}
              data-sound="confirm"
              onClick={() => {
                setPicking(false)
                onEditingChange(false)
              }}
            >
              <Check size={14} />
            </button>
          </>
        ) : (
          <>
            <span className="board-card-title">{item.title || label}</span>
            {item.url && (
              <button
                type="button"
                aria-label={tr('boardCard.abrirNoNavegador')}
                title={tr('boardCard.abrirNoNavegador')}
                onClick={() => window.open(item.url, '_blank')}
              >
                <ExternalLink size={13} />
              </button>
            )}
            <button
              type="button"
              aria-label={tr('boardCard.editarBloco')}
              title={tr('boardCard.editar')}
              onClick={() => onEditingChange(true)}
            >
              <Pencil size={13} />
            </button>
          </>
        )}
        <button
          type="button"
          aria-label={tr('boardCard.excluirBloco')}
          title={tr('boardCard.excluirBloco')}
          data-sound="delete"
          onClick={onRemove}
        >
          <Trash2 size={13} />
        </button>
      </header>
      {editing && picking && (
        <div className="board-card-picker" ref={pickerRef}>
          {item.type === 'text' && (
            <div role="group" aria-label={tr('boardCard.tamanhoDoTexto')}>
              {TEXT_SIZES.map((name, size) => (
                <button
                  key={name}
                  type="button"
                  className="board-size"
                  aria-label={name}
                  title={name}
                  aria-pressed={(item.size ?? 1) === size}
                  onClick={() => onChange({ size })}
                  style={{ fontSize: 11 + size * 3 }}
                >
                  A
                </button>
              ))}
            </div>
          )}
          <div
            role="group"
            aria-label={
              item.type === 'text' ? tr('boardCard.corDoTexto') : tr('boardCard.corDoBloco')
            }
          >
            <button
              type="button"
              className="board-swatch"
              aria-label={tr('boardCard.semCor')}
              title={tr('boardCard.semCor')}
              aria-pressed={item.color === null}
              onClick={() => onChange({ color: null })}
            />
            {BOARD_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className="board-swatch"
                data-color={color}
                aria-label={COLOR_NAMES[color]}
                title={COLOR_NAMES[color]}
                aria-pressed={item.color === color}
                onClick={() => onChange({ color })}
              />
            ))}
          </div>
          <input
            aria-label={tr('boardCard.etiquetaDoBloco')}
            placeholder="Etiqueta (opcional)"
            maxLength={MAX_BOARD_LABEL_LENGTH}
            value={item.label}
            onChange={(event) => onChange({ label: event.target.value })}
          />
        </div>
      )}
      <div className="board-card-body">
        <CardBody
          item={item}
          editing={editing}
          onChange={onChange}
          taskId={taskId}
          onOpenTask={onOpenTask}
          onGoToTask={onGoToTask}
        />
      </div>
      {item.label && <span className="board-card-label">{item.label}</span>}
      {BOARD_SIDES.map((side) => (
        <button
          key={side}
          type="button"
          className={`board-card-port ${side}`}
          aria-label={tr('boardCard.puxarLigacao', { v: SIDE_NAMES[side] })}
          onPointerDown={(event) => onLinkStart(event, side)}
        />
      ))}
      <span className="board-card-resize" aria-hidden="true" onPointerDown={onResizeStart} />
    </article>
  )
}

function CardBody({
  item,
  editing,
  onChange,
  taskId,
  onOpenTask,
  onGoToTask
}: {
  item: BoardItem
  editing: boolean
  onChange: (patch: CardPatch) => void
  taskId: string
  onOpenTask: (task: Task) => void
  onGoToTask: (task: Task) => void
}): React.JSX.Element {
  const props = { item, editing, onChange }
  switch (item.type) {
    case 'table':
      return <TableBody {...props} />
    case 'progress':
      return <Progress {...props} />
    case 'date':
      return <DateBody {...props} />
    case 'timer':
      return <TimerBody taskId={taskId} />
    case 'flashcard':
      return <Flashcard {...props} />
    case 'taskref':
      return (
        <TaskBlock
          item={item}
          onChange={onChange}
          onOpenBoard={onOpenTask}
          onGoToTask={onGoToTask}
        />
      )
    // O grupo é só a moldura com título.
    case 'group':
      return <></>
    case 'checklist':
      return <Checklist item={item} editing={editing} onChange={onChange} />
    case 'link':
      return <LinkBody item={item} editing={editing} onChange={onChange} />
    case 'image':
      return <ImageBody key={item.url} item={item} editing={editing} onChange={onChange} />
    case 'youtube':
      return <VideoBody key={item.url} item={item} editing={editing} onChange={onChange} />
    default:
      if (!editing) {
        // Só a nota interpreta Markdown: código e citação mostram o texto como foi escrito.
        if (item.type !== 'note') return <p className="board-card-copy">{item.text}</p>
        return (
          <div className="board-card-copy board-markdown board-scroll">
            <MarkdownPreview value={item.text} />
          </div>
        )
      }
      return (
        <textarea
          aria-label={tr('boardCard.textoDoBloco')}
          placeholder={
            item.type === 'code'
              ? tr('boardCard.coleOCodigoAqui')
              : item.type === 'quote'
                ? tr('boardCard.coleACitacaoAqui')
                : item.type === 'note'
                  ? tr('boardCard.escrevaEmMarkdown')
                  : tr('boardCard.escrevaAqui')
          }
          spellCheck={item.type !== 'code'}
          maxLength={MAX_BOARD_TEXT_LENGTH}
          value={item.text}
          onChange={(event) => onChange({ text: event.target.value })}
        />
      )
  }
}

function Checklist({
  item,
  editing,
  onChange
}: {
  item: BoardItem
  editing: boolean
  onChange: (patch: CardPatch) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const update = (id: string, patch: { text?: string; done?: boolean }): void =>
    onChange({
      entries: item.entries.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry))
    })
  function add(): void {
    if (!draft.trim() || item.entries.length >= MAX_BOARD_ENTRIES) return
    onChange({
      entries: [...item.entries, { id: crypto.randomUUID(), text: draft.trim(), done: false }]
    })
    setDraft('')
  }
  return (
    <ul className="board-checklist">
      {item.entries.map((entry) => (
        <li key={entry.id} className={entry.done ? 'done' : undefined}>
          <input
            type="checkbox"
            aria-label={tr('boardCard.marcar', { text: entry.text })}
            checked={entry.done}
            onChange={(event) => update(entry.id, { done: event.target.checked })}
          />
          {editing ? (
            <>
              <input
                aria-label={tr('boardCard.itemDaLista')}
                maxLength={MAX_BOARD_TITLE_LENGTH}
                value={entry.text}
                onChange={(event) => update(entry.id, { text: event.target.value })}
              />
              <button
                type="button"
                aria-label={tr('boardCard.remover', { text: entry.text })}
                onClick={() =>
                  onChange({ entries: item.entries.filter((other) => other.id !== entry.id) })
                }
              >
                <X size={12} />
              </button>
            </>
          ) : (
            <span>{entry.text}</span>
          )}
        </li>
      ))}
      {editing && item.entries.length < MAX_BOARD_ENTRIES && (
        <li>
          <Plus size={13} aria-hidden="true" />
          <input
            aria-label={tr('boardCard.novoItemDaLista')}
            placeholder={tr('boardCard.novoItem')}
            maxLength={MAX_BOARD_TITLE_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={add}
            onKeyDown={(event) => {
              if (event.key === 'Enter') add()
            }}
          />
        </li>
      )}
    </ul>
  )
}

/** Campo de endereço: só grava quando o valor é válido, ao confirmar ou sair dele. */
function UrlField({
  placeholder,
  accepts,
  error,
  onSubmit,
  initial = ''
}: {
  initial?: string
  placeholder: string
  accepts: (url: string) => boolean
  error: string
  onSubmit: (url: string) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(initial)
  const [failed, setFailed] = useState(false)
  function submit(): void {
    const value = draft.trim()
    if (!value) {
      setFailed(false)
      // Apagar um endereço que existia também vale como mudança.
      if (initial) onSubmit('')
      return
    }
    const url = /^https?:\/\//i.test(value) ? value : `https://${value}`
    if (url.length > MAX_BOARD_URL_LENGTH || !accepts(url)) return setFailed(true)
    onSubmit(url)
  }
  return (
    <div className="board-url-field">
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value)
          setFailed(false)
        }}
        onBlur={submit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') submit()
        }}
      />
      {failed && <small role="alert">{error}</small>}
    </div>
  )
}

function ChangeUrl({ onClear }: { onClear: () => void }): React.JSX.Element {
  return (
    <button type="button" className="board-change-url" onClick={onClear}>
      {tr('boardCard.trocarEndereco')}
    </button>
  )
}

function LinkBody({
  item,
  editing,
  onChange
}: {
  item: BoardItem
  editing: boolean
  onChange: (patch: CardPatch) => void
}): React.JSX.Element {
  if (!editing) return <LinkPreview url={item.url} text={item.text} />
  return (
    <>
      <label className="board-flash-field board-link-field">
        Link
        <UrlField
          key={item.url}
          initial={item.url}
          placeholder={tr('boardCard.coleOLink')}
          accepts={isWebUrl}
          error={tr('boardCard.enderecoInvalido')}
          onSubmit={(url) => onChange({ url })}
        />
      </label>
      <label className="board-flash-field board-link-field">
        {tr('boardCard.descricao')}
        <textarea
          placeholder={tr('boardCard.opcional')}
          maxLength={MAX_BOARD_TEXT_LENGTH}
          value={item.text}
          onChange={(event) => onChange({ text: event.target.value })}
        />
      </label>
    </>
  )
}

/** Capa montada só com o endereço: nada da página é baixado além do ícone do site. */
function LinkPreview({ url, text }: { url: string; text: string }): React.JSX.Element {
  const [broken, setBroken] = useState<string[]>([])
  if (!url) return <p className="board-card-copy">{text || tr('boardCard.semEndereco')}</p>
  const { hostname, pathname, search, origin } = new URL(url)
  const host = hostname.replace(/^www\./, '')
  const video = youtubeVideoId(url)
  const thumbnail = video ? `https://i.ytimg.com/vi/${video}/mqdefault.jpg` : ''
  const icon = `${origin}/favicon.ico`
  const path = decodeURI(pathname + search).replace(/^\/$/, '')
  // Matiz estável por site, para cada um ter a sua cor.
  const hue = [...host].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 0)
  const fail = (source: string): void => setBroken((list) => [...list, source])
  return (
    <>
      <div className="board-link-cover" style={{ '--link-hue': hue } as React.CSSProperties}>
        {thumbnail && !broken.includes(thumbnail) ? (
          <img src={thumbnail} alt="" draggable={false} onError={() => fail(thumbnail)} />
        ) : (
          <b aria-hidden="true">{host[0].toUpperCase()}</b>
        )}
      </div>
      <div className="board-link-info">
        <span className="board-link-icon">
          {broken.includes(icon) ? (
            <Globe size={15} />
          ) : (
            <img src={icon} alt="" draggable={false} onError={() => fail(icon)} />
          )}
        </span>
        <span>
          <strong>{host}</strong>
          <small title={url}>{path || url}</small>
        </span>
        <button
          type="button"
          aria-label={tr('boardCard.abrirLink')}
          title={tr('boardCard.abrirLink')}
          onClick={() => window.open(url, '_blank')}
        >
          <ArrowUpRight size={15} />
        </button>
      </div>
      {text && <p className="board-card-copy">{text}</p>}
    </>
  )
}

function ImageBody({
  item,
  editing,
  onChange
}: {
  item: BoardItem
  editing: boolean
  onChange: (patch: CardPatch) => void
}): React.JSX.Element {
  const [broken, setBroken] = useState(false)
  if (!item.url)
    return !editing ? (
      <p className="board-card-copy">{tr('boardCard.semImagem')}</p>
    ) : (
      <UrlField
        placeholder={tr('boardCard.coleOLinkDaImagem')}
        accepts={(url) => isWebUrl(url) && url.startsWith('https://')}
        error={tr('boardCard.useUmEnderecoHttps')}
        onSubmit={(url) => onChange({ url })}
      />
    )
  return (
    <>
      {broken ? (
        <p className="board-media-error" role="alert">
          {tr('boardCard.naoFoiPossivelCarregarA')}
        </p>
      ) : (
        <img
          className="board-image"
          src={item.url}
          alt={item.title}
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
        />
      )}
      {editing && <ChangeUrl onClear={() => onChange({ url: '' })} />}
    </>
  )
}

function VideoBody({
  item,
  editing,
  onChange
}: {
  item: BoardItem
  editing: boolean
  onChange: (patch: CardPatch) => void
}): React.JSX.Element {
  const [playing, setPlaying] = useState(false)
  const videoId = youtubeVideoId(item.url)
  if (!videoId)
    return !editing ? (
      <p className="board-card-copy">{tr('boardCard.semVideo')}</p>
    ) : (
      <UrlField
        placeholder={tr('boardCard.coleOLinkDoYoutube')}
        accepts={(url) => youtubeVideoId(url) !== null}
        error={tr('boardCard.esseNaoPareceUmVideo')}
        onSubmit={(url) => onChange({ url })}
      />
    )
  return (
    <>
      <div className="board-video">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
            title={item.title || tr('boardCard.videoDoYoutube')}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button
            type="button"
            aria-label={tr('boardCard.tocarVideo')}
            onClick={() => setPlaying(true)}
          >
            <img src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`} alt="" draggable={false} />
            <Play size={28} fill="currentColor" aria-hidden="true" />
          </button>
        )}
      </div>
      {editing && <ChangeUrl onClear={() => onChange({ url: '' })} />}
    </>
  )
}
