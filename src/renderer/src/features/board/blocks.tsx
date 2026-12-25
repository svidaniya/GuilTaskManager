import { useEffect, useState } from 'react'
import { Minus, Pause, Play, Plus } from 'lucide-react'
import {
  MAX_BOARD_COLUMNS,
  MAX_BOARD_COUNT,
  MAX_BOARD_ROWS,
  MAX_BOARD_TEXT_LENGTH,
  MAX_BOARD_TITLE_LENGTH,
  type BoardItem
} from '../../../../shared/board'
import type { TimeTrackerState } from '../../../../shared/task'
import { data } from '../../api/data'
import type { CardPatch } from './BoardCard'
import { TRACKER_CHANGED_EVENT } from './boardEvents'
import { language, tr } from '../../../../shared/i18n'

/** Conteúdo dos blocos que têm controles próprios. */
interface BlockProps {
  item: BoardItem
  editing: boolean
  onChange: (patch: CardPatch) => void
}

export function TableBody({ item, editing, onChange }: BlockProps): React.JSX.Element {
  const rows = item.rows ?? []
  const columns = rows[0]?.length ?? 0
  const setCell = (row: number, column: number, value: string): void =>
    onChange({
      rows: rows.map((cells, r) =>
        r === row ? cells.map((cell, c) => (c === column ? value : cell)) : cells
      )
    })
  return (
    <>
      <div className="board-table board-scroll">
        <table>
          <tbody>
            {rows.map((cells, row) => (
              <tr key={row}>
                {cells.map((cell, column) => (
                  <td key={column}>
                    {editing ? (
                      <input
                        aria-label={tr('blocks.linhaColuna', { v: row + 1, v2: column + 1 })}
                        maxLength={MAX_BOARD_TITLE_LENGTH}
                        value={cell}
                        onChange={(event) => setCell(row, column, event.target.value)}
                      />
                    ) : (
                      cell
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <div className="board-block-actions">
          <button
            type="button"
            disabled={rows.length >= MAX_BOARD_ROWS}
            onClick={() => onChange({ rows: [...rows, Array<string>(columns || 1).fill('')] })}
          >
            {tr('blocks.linha')}
          </button>
          <button
            type="button"
            disabled={rows.length <= 1}
            onClick={() => onChange({ rows: rows.slice(0, -1) })}
          >
            {tr('blocks.linha2')}
          </button>
          <button
            type="button"
            disabled={columns >= MAX_BOARD_COLUMNS}
            onClick={() => onChange({ rows: rows.map((cells) => [...cells, '']) })}
          >
            {tr('blocks.coluna')}
          </button>
          <button
            type="button"
            disabled={columns <= 1}
            onClick={() => onChange({ rows: rows.map((cells) => cells.slice(0, -1)) })}
          >
            {tr('blocks.coluna2')}
          </button>
        </div>
      )}
    </>
  )
}

export function Progress({ item, editing, onChange }: BlockProps): React.JSX.Element {
  const value = item.value ?? 0
  const total = item.total ?? 10
  const percent = Math.min(100, Math.round((value / total) * 100))
  const number = (text: string, min: number): number =>
    Math.min(MAX_BOARD_COUNT, Math.max(min, Math.round(Number(text)) || min))
  return (
    <div className="board-counter">
      <div className="board-counter-row">
        {!editing && (
          <button
            type="button"
            className="board-step"
            aria-label={tr('blocks.diminuir')}
            disabled={value <= 0}
            onClick={() => onChange({ value: value - 1 })}
          >
            <Minus size={18} />
          </button>
        )}
        <p>
          <strong>{value}</strong>
          <span>{tr('blocks.de', { total })}</span>
        </p>
        {!editing && (
          // Como na lista, contar não precisa entrar na edição.
          <button
            type="button"
            className="board-step"
            aria-label={tr('blocks.aumentar')}
            disabled={value >= MAX_BOARD_COUNT}
            onClick={() => onChange({ value: value + 1 })}
          >
            <Plus size={18} />
          </button>
        )}
      </div>
      <div
        className="board-progress"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <small>{percent === 100 ? tr('blocks.concluido') : `${percent}%`}</small>
      {editing && (
        <div className="board-counter-fields">
          <label>
            {tr('blocks.atual')}
            <input
              type="number"
              min={0}
              value={value}
              onChange={(event) => onChange({ value: number(event.target.value, 0) })}
            />
          </label>
          <label>
            {tr('blocks.meta')}
            <input
              type="number"
              min={1}
              value={total}
              onChange={(event) => onChange({ total: number(event.target.value, 1) })}
            />
          </label>
        </div>
      )}
    </div>
  )
}

export function DateBody({ item, editing, onChange }: BlockProps): React.JSX.Element {
  const [today] = useState(() => new Date().setHours(0, 0, 0, 0))
  if (editing)
    return (
      <input
        type="date"
        className="board-date-input"
        aria-label={tr('blocks.dataDoPrazo')}
        value={item.date ?? ''}
        onChange={(event) => onChange({ date: event.target.value })}
      />
    )
  if (!item.date) return <p className="board-card-copy">{tr('blocks.semData')}</p>
  const date = new Date(`${item.date}T00:00:00`)
  const days = Math.round((date.getTime() - today) / 86_400_000)
  const count = Math.abs(days) === 1 ? '1 dia' : tr('blocks.dias', { v: Math.abs(days) })
  const tone = days < 0 ? 'overdue' : days <= 2 ? 'soon' : 'ahead'
  return (
    <div className={`board-date ${tone}`}>
      <time dateTime={item.date}>
        <span>{date.toLocaleDateString(language(), { month: 'short' }).replace('.', '')}</span>
        <strong>{date.getDate()}</strong>
      </time>
      <div>
        <b>{date.toLocaleDateString(language(), { weekday: 'long' })}</b>
        <em>
          {days === 0
            ? tr('blocks.eHoje')
            : days > 0
              ? tr('blocks.faltam', { count })
              : tr('blocks.passouHa', { count })}
        </em>
      </div>
    </div>
  )
}

function duration(seconds: number): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
}

/** Usa o mesmo cronômetro da tarefa, então o tempo entra no histórico dela. */
export function TimerBody({ taskId }: { taskId: string }): React.JSX.Element {
  if (!taskId)
    return <p className="setting-description">{tr('blocks.oCronometroFuncionaNaTarefa')}</p>
  return <TaskTimer taskId={taskId} />
}

function TaskTimer({ taskId }: { taskId: string }): React.JSX.Element {
  const [tracker, setTracker] = useState<TimeTrackerState | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const startedAt = tracker?.active?.taskId === taskId ? tracker.active.startedAt : null

  useEffect(() => {
    const load = (): void => {
      void data.tracker.get().then(
        (next) => setTracker(next),
        () => setError(tr('blocks.naoFoiPossivelLerO'))
      )
    }
    load()
    window.addEventListener(TRACKER_CHANGED_EVENT, load)
    return () => window.removeEventListener(TRACKER_CHANGED_EVENT, load)
  }, [])
  useEffect(() => {
    if (!startedAt) return
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [startedAt])

  async function toggle(): Promise<void> {
    setBusy(true)
    setError('')
    try {
      setTracker(await (startedAt ? data.tracker.pause(taskId) : data.tracker.start(taskId)))
      setNow(Date.now())
      window.dispatchEvent(new Event(TRACKER_CHANGED_EVENT))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr('blocks.naoFoiPossivelUsarO'))
    } finally {
      setBusy(false)
    }
  }

  const running = startedAt ? Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000)) : 0
  return (
    <div className={`board-timer${startedAt ? ' running' : ''}`}>
      <strong>{duration((tracker?.totals[taskId] ?? 0) + running)}</strong>
      <button type="button" disabled={!tracker || busy} onClick={() => void toggle()}>
        {startedAt ? <Pause size={14} /> : <Play size={14} />}
        {startedAt ? tr('blocks.pausar') : tr('blocks.iniciar')}
      </button>
      {error && <small role="alert">{error}</small>}
    </div>
  )
}

export function Flashcard({ item, editing, onChange }: BlockProps): React.JSX.Element {
  const [flipped, setFlipped] = useState(false)
  if (editing)
    return (
      <>
        <label className="board-flash-field">
          {tr('blocks.pergunta')}
          <textarea
            placeholder={tr('blocks.oQueVoceQuerLembrar')}
            maxLength={MAX_BOARD_TEXT_LENGTH}
            value={item.text}
            onChange={(event) => onChange({ text: event.target.value })}
          />
        </label>
        <label className="board-flash-field">
          {tr('blocks.resposta')}
          <textarea
            placeholder={tr('blocks.aRespostaNoVersoDa')}
            maxLength={MAX_BOARD_TEXT_LENGTH}
            value={item.answer ?? ''}
            onChange={(event) => onChange({ answer: event.target.value })}
          />
        </label>
      </>
    )
  // Não é um <button>: assim a carta também pode ser arrastada pela face.
  return (
    <div
      className={`board-flip${flipped ? ' flipped' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={flipped}
      onClick={() => setFlipped((value) => !value)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        setFlipped((value) => !value)
      }}
    >
      <div className="board-flip-card">
        <div className="board-face" aria-hidden={flipped}>
          <small>{item.title || tr('blocks.pergunta')}</small>
          <p className="board-card-copy">{item.text || tr('blocks.semPergunta')}</p>
          <em>{tr('blocks.cliqueParaVirar')}</em>
        </div>
        <div className="board-face back" aria-hidden={!flipped}>
          <small>{tr('blocks.resposta')}</small>
          <p className="board-card-copy">{item.answer || tr('blocks.semResposta')}</p>
          <em>{tr('blocks.cliqueParaVoltar')}</em>
        </div>
      </div>
    </div>
  )
}
