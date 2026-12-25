import { useState } from 'react'
import { Network } from 'lucide-react'
import type { Task } from '../../../../shared/task'
import { useHasBoard } from './boardIndex'
import { TaskBoard } from './TaskBoard'
import { tr } from '../../../../shared/i18n'

/** Atalho das listas para o mural; só aparece quando há conteúdo nele. */
export function BoardButton({ task }: { task: Task }): React.JSX.Element | null {
  const hasBoard = useHasBoard(task.id)
  const [open, setOpen] = useState(false)
  // Continua montado enquanto aberto, mesmo que o último bloco seja excluído.
  if (!hasBoard && !open) return null
  return (
    <>
      <button
        type="button"
        className="task-icon-action"
        aria-label={tr('boardButton.abrirMuralDe', { title: task.title })}
        title={tr('boardButton.abrirMural')}
        onClick={() => setOpen(true)}
      >
        <Network size={14} aria-hidden="true" />
      </button>
      {open && <TaskBoard task={task} onClose={() => setOpen(false)} />}
    </>
  )
}
