import { useEffect, useState } from 'react'
import { Check, CirclePlus } from 'lucide-react'
import type { Tag, Task, TaskStatusDefinition } from '../../../../shared/task'
import { Button, Input } from '../../components/ui'
import { TaskDetailsDialog } from './TaskDetailsDialog'
import { TaskRow } from './TaskRow'

export function TaskWorkspace({
  onOpenAppearance
}: {
  onOpenAppearance: () => void
}): React.JSX.Element {
  const [tasks, setTasks] = useState<Task[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [newTitle, setNewTitle] = useState('')
  const [error, setError] = useState('')
  const [selectedTask, setSelectedTask] = useState<Task | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [statuses, setStatuses] = useState<TaskStatusDefinition[]>([])
  const [tags, setTags] = useState<Tag[]>([])

  useEffect(() => {
    window.api.statuses
      .list()
      .then(setStatuses)
      .catch(() => setStatuses([]))
    window.api.tags
      .list()
      .then(setTags)
      .catch((loadError: unknown) =>
        setError(
          loadError instanceof Error ? loadError.message : 'Não foi possível carregar as tags.'
        )
      )
  }, [])

  useEffect(() => {
    const interval = window.setInterval(() => setCurrentTime(Date.now()), 60_000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    let ignore = false
    window.api.tasks
      .list()
      .then((loadedTasks) => {
        if (ignore) return
        setTasks(loadedTasks)
        setCurrentTime(Date.now())
        setError('')
      })
      .catch((loadError: unknown) => {
        if (ignore) return
        setError(
          loadError instanceof Error ? loadError.message : 'Não foi possível carregar as tarefas.'
        )
      })
      .finally(() => {
        if (!ignore) setIsLoading(false)
      })
    return () => {
      ignore = true
    }
  }, [])

  async function createTask(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    try {
      const task = await window.api.tasks.create({ title: newTitle })
      setTasks((current) => [...current, task])
      setNewTitle('')
      setError('')
    } catch (createError) {
      setError(
        createError instanceof Error ? createError.message : 'Não foi possível criar a tarefa.'
      )
    }
  }

  async function updateTask(task: Task, operation: () => Promise<Task>): Promise<boolean> {
    try {
      const updatedTask = await operation()
      setTasks((current) => current.map((item) => (item.id === task.id ? updatedTask : item)))
      setError('')
      return true
    } catch (updateError) {
      setError(
        updateError instanceof Error ? updateError.message : 'Não foi possível atualizar a tarefa.'
      )
      return false
    }
  }

  async function removeTask(task: Task): Promise<void> {
    if (
      !window.confirm(`Excluir “${task.title}” permanentemente? Esta ação não pode ser desfeita.`)
    )
      return
    try {
      await window.api.tasks.delete(task.id)
      setTasks((current) => current.filter((item) => item.id !== task.id))
      setError('')
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : 'Não foi possível excluir a tarefa.'
      )
    }
  }

  return (
    <div className="task-workspace">
      <div className="section-caption-row task-section-heading">
        <div>
          <h2 className="subheading">Todas as tarefas</h2>
          <p className="subheading-description">
            {tasks.length} {tasks.length === 1 ? 'tarefa' : 'tarefas'}
          </p>
        </div>
      </div>

      <form className="task-create-form" onSubmit={createTask}>
        <CirclePlus size={17} aria-hidden="true" />
        <Input
          aria-label="Título da nova tarefa"
          maxLength={500}
          placeholder="Adicionar uma tarefa..."
          required
          value={newTitle}
          onChange={(event) => setNewTitle(event.target.value)}
        />
        <Button
          variant="outline"
          className="create-task-button"
          type="submit"
          disabled={!newTitle.trim()}
        >
          Adicionar
        </Button>
      </form>

      {error && !selectedTask && (
        <p className="task-error" role="alert">
          {error}
        </p>
      )}

      <div className="task-list" aria-live="polite">
        {isLoading ? (
          <p className="task-list-message">Carregando tarefas...</p>
        ) : tasks.length === 0 ? (
          <div className="task-empty-state">
            <span className="empty-icon">
              <Check size={19} />
            </span>
            <div>
              <h3>Nenhuma tarefa por enquanto</h3>
              <p>Adicione uma tarefa acima para começar a organizar suas atividades.</p>
            </div>
          </div>
        ) : (
          tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              currentTime={currentTime}
              onUpdate={(operation) => updateTask(task, operation)}
              onDelete={() => void removeTask(task)}
              onOpenDetails={() => setSelectedTask(task)}
              statuses={statuses}
            />
          ))
        )}
      </div>
      {selectedTask && (
        <TaskDetailsDialog
          task={selectedTask}
          tags={tags}
          error={error}
          onOpenAppearance={onOpenAppearance}
          onRefresh={async () => {
            const refreshed = await window.api.tasks.list()
            setTasks(refreshed)
            setSelectedTask(refreshed.find((item) => item.id === selectedTask.id) ?? null)
          }}
          onClose={() => setSelectedTask(null)}
          onSave={async (input) => {
            const saved = await updateTask(selectedTask, () =>
              window.api.tasks.update(selectedTask.id, input)
            )
            if (saved) setSelectedTask(null)
            return saved
          }}
        />
      )}
    </div>
  )
}
