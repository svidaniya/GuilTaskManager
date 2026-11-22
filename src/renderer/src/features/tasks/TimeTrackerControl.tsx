import { useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { Button } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'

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
      aria-label={`Tempo rastreado para ${taskTitle}`}
    >
      <>
        {!compact && <span className="time-tracker-indicator" aria-hidden="true" />}
        <time className="time-tracker-time" aria-label={`Tempo rastreado: ${formatTime(elapsed)}`}>
          {formatTime(elapsed)}
        </time>
      </>
      <span className="time-tracker-buttons">
        <Button
          variant={active ? 'secondary' : 'ghost'}
          className={`time-tracker-button${compact ? ' compact' : ''}`}
          type="button"
          iconOnly={compact}
          aria-label={`${active ? 'Pausar' : 'Iniciar'} cronômetro de ${taskTitle}`}
          title={`${active ? 'Pausar' : 'Iniciar'} cronômetro`}
          aria-pressed={active}
          disabled={disabled}
          onClick={() => onToggle(taskId, active)}
        >
          {active ? <Pause size={14} /> : <Play size={14} />}
          {!compact && <span>{active ? 'Pausar' : 'Iniciar'}</span>}
        </Button>
        {onReset && (
          <Button
            variant="ghost"
            className="time-tracker-reset-button"
            type="button"
            iconOnly
            aria-label={`Reiniciar rastreamento de ${taskTitle}`}
            title="Reiniciar rastreamento e apagar sessões"
            disabled={disabled}
            onClick={() => setConfirmReset(true)}
          >
            <RotateCcw size={14} />
          </Button>
        )}
      </span>
      {confirmReset && (
        <ConfirmationDialog
          title="Reiniciar rastreamento?"
          message="Reiniciar o rastreamento apagará o tempo acumulado e todas as sessões desta tarefa. Esta ação não pode ser desfeita. Deseja continuar?"
          confirmLabel="Reiniciar rastreamento"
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
