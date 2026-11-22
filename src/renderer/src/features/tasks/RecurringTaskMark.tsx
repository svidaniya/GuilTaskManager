import { Repeat2 } from 'lucide-react'

export function RecurringTaskMark(): React.JSX.Element {
  return (
    <span className="recurring-task-mark" role="img" aria-label="Tarefa recorrente" title="Tarefa recorrente">
      <Repeat2 size={12} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}
