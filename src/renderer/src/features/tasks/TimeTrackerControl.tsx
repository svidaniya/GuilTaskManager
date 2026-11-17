import { Pause, Play } from 'lucide-react'
import { Button } from '../../components/ui'

export function TimeTrackerControl({
  taskId,
  taskTitle,
  active,
  startedAt,
  totalSeconds,
  disabled,
  currentTime,
  onToggle,
  compact = false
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
}): React.JSX.Element {
  const elapsed =
    totalSeconds +
    (active && startedAt ? Math.floor((currentTime - new Date(startedAt).getTime()) / 1000) : 0)
  return (
    <div
      className={`time-tracker-control${active ? ' is-running' : ''}${compact ? ' compact' : ''}`}
      aria-label={`Tempo rastreado para ${taskTitle}`}
    >
      <span className="time-tracker-indicator" aria-hidden="true" />
      <time className="time-tracker-time" aria-label={`Tempo rastreado: ${formatTime(elapsed)}`}>
        {formatTime(elapsed)}
      </time>
      <Button
        variant={active ? 'secondary' : 'ghost'}
        className={`time-tracker-button${compact ? ' compact' : ''}`}
        type="button"
        aria-label={`${active ? 'Pausar' : 'Iniciar'} cronômetro de ${taskTitle}`}
        title={`${active ? 'Pausar' : 'Iniciar'} cronômetro`}
        aria-pressed={active}
        disabled={disabled}
        onClick={() => onToggle(taskId, active)}
      >
        {active ? <Pause size={14} /> : <Play size={14} />}
        {!compact && <span>{active ? 'Pausar' : 'Iniciar'}</span>}
      </Button>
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
