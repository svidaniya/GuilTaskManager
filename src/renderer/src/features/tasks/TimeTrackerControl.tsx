import { useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { Button } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { tr } from '../../../../shared/i18n'

export function TimeTrackerControl({
  taskId,
  taskTitle,
  active,
  startedAt,
  totalSeconds,
  disabled,
  currentTime,
  onToggle,
  compact = false,
  onReset
}: {
  taskId: string
  taskTitle: string
  active: boolean
  startedAt: string | null
  totalSeconds: number
  disabled?: boolean
  currentTime: number
  onToggle: (taskId: string, active: boolean) => void
  compact?: boolean
  onReset?: () => Promise<void>
}): React.JSX.Element {
  const [confirmReset, setConfirmReset] = useState(false)
  const elapsed =
    totalSeconds +
    (active && startedAt ? Math.floor((currentTime - new Date(startedAt).getTime()) / 1000) : 0)
  return (
    <div
      className={`time-tracker-control${active ? ' is-running' : ''}${compact ? ' compact' : ''}${onReset ? ' has-reset' : ''}`}
      aria-label={tr('timeTrackerControl.tempoRastreadoPara', { taskTitle })}
    >
      <>
        {!compact && <span className="time-tracker-indicator" aria-hidden="true" />}
        <time
          className="time-tracker-time"
          aria-label={tr('timeTrackerControl.tempoRastreado', { v: formatTime(elapsed) })}
        >
          {formatTime(elapsed)}
        </time>
      </>
      <span className="time-tracker-buttons">
        <Button
          variant={active ? 'secondary' : 'ghost'}
          className={`time-tracker-button${compact ? ' compact' : ''}`}
          type="button"
          iconOnly={compact}
          aria-label={tr('timeTrackerControl.cronometroDe', {
            v: active ? tr('blocks.pausar') : tr('blocks.iniciar'),
            taskTitle
          })}
          title={tr('timeTrackerControl.cronometro', {
            v: active ? tr('blocks.pausar') : tr('blocks.iniciar')
          })}
          aria-pressed={active}
          disabled={disabled}
          onClick={() => onToggle(taskId, active)}
        >
          {active ? <Pause size={14} /> : <Play size={14} />}
          {!compact && <span>{active ? tr('blocks.pausar') : tr('blocks.iniciar')}</span>}
        </Button>
        {onReset && (
          <Button
            variant="ghost"
            className="time-tracker-reset-button"
            type="button"
            iconOnly
            aria-label={tr('timeTrackerControl.reiniciarRastreamentoDe', { taskTitle })}
            title={tr('timeTrackerControl.reiniciarRastreamentoEApagarSessoes')}
            disabled={disabled}
            onClick={() => setConfirmReset(true)}
          >
            <RotateCcw size={14} />
          </Button>
        )}
      </span>
      {confirmReset && (
        <ConfirmationDialog
          title={tr('timeTrackerControl.reiniciarRastreamento')}
          message={tr('timeTrackerControl.reiniciarORastreamentoApagaraO')}
          confirmLabel={tr('timeTrackerControl.reiniciarRastreamento2')}
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            setConfirmReset(false)
            if (onReset) void onReset()
          }}
        />
      )}
    </div>
  )
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}
