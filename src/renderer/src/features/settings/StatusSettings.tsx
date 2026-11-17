import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, CirclePlus, Layers3, RotateCcw, Trash2 } from 'lucide-react'
import type { TaskStatusDefinition } from '../../../../shared/task'
import { Button, ColorPicker, Input, SelectPicker } from '../../components/ui'

export function StatusSettings(): React.JSX.Element {
  const [statuses, setStatuses] = useState<TaskStatusDefinition[]>([])
  const [name, setName] = useState('')
  const [color, setColor] = useState('#8b7cf6')
  const [error, setError] = useState('')
  useEffect(() => {
    window.api.statuses
      .list()
      .then(setStatuses)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Falha ao carregar status.'))
  }, [])
  async function save(
    input: {
      name: string
      color: string
      position?: number
      isInitial?: boolean
      isCompleted?: boolean
      isCancelled?: boolean
    },
    previous?: string
  ): Promise<void> {
    try {
      setStatuses(await window.api.statuses.save(input, previous))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar o status.')
    }
  }
  async function remove(item: TaskStatusDefinition): Promise<void> {
    const replacement = statuses.find((other) => other.name !== item.name)?.name
    if (!replacement) return
    if (
      !window.confirm(
        `Excluir o status “${item.name}”? As tarefas associadas serão mantidas e movidas para “${replacement}”.`
      )
    )
      return
    try {
      setStatuses(await window.api.statuses.delete(item.name, replacement))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível excluir o status.')
    }
  }
  async function reset(): Promise<void> {
    if (
      !window.confirm(
        'Restaurar os status padr\u00e3o? Status personalizados comuns ir\u00e3o para Pendente; status personalizados de conclus\u00e3o ou cancelamento ser\u00e3o mapeados para os equivalentes padr\u00e3o. Tarefas e demais dados ser\u00e3o mantidos.'
      )
    )
      return
    try {
      setStatuses(await window.api.statuses.reset())
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'N\u00e3o foi poss\u00edvel restaurar os status.')
    }
  }
  return (
    <div className="settings-card status-settings">
      <div className="status-settings-header">
        <div className="setting-heading">
          <div className="setting-icon">
            <Layers3 size={17} />
          </div>
          <div>
            <h2>Status das tarefas</h2>
            <p>Personalize nomes, cores, ordem e as funções especiais.</p>
          </div>
        </div>
        <Button
          variant="outline"
          className="status-reset-button"
          type="button"
          onClick={() => void reset()}
        >
          <RotateCcw size={13} /> Restaurar padrões
        </Button>
      </div>
      {statuses.map((item, index) => (
        <div className="status-setting-row" key={item.name}>
          <Input
            aria-label={`Nome do status ${item.name}`}
            maxLength={40}
            defaultValue={item.name}
            onBlur={(e) => {
              if (e.target.value.trim() !== item.name)
                void save({ ...item, name: e.target.value.trim() }, item.name)
            }}
          />
          <ColorPicker
            label={`Cor de ${item.name}`}
            value={item.color}
            onChange={(color) => void save({ ...item, color }, item.name)}
          />
          <SelectPicker
            label={`Função de ${item.name}`}
            value={
              item.isInitial
                ? 'initial'
                : item.isCompleted
                  ? 'completed'
                  : item.isCancelled
                    ? 'cancelled'
                    : 'normal'
            }
            onChange={(next) =>
              void save(
                {
                  ...item,
                  isInitial: next === 'initial',
                  isCompleted: next === 'completed',
                  isCancelled: next === 'cancelled'
                },
                item.name
              )
            }
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'initial', label: 'Inicial' },
              { value: 'completed', label: 'Conclusão' },
              { value: 'cancelled', label: 'Cancelamento' }
            ]}
          />
          <Button
            variant="ghost"
            className="settings-icon-button"
            type="button"
            aria-label={`Mover ${item.name} para cima`}
            title="Mover para cima"
            disabled={index === 0}
            onClick={() => void save({ ...item, position: index - 1 }, item.name)}
          >
            <ArrowUp size={14} />
          </Button>
          <Button
            variant="ghost"
            className="settings-icon-button"
            type="button"
            aria-label={`Mover ${item.name} para baixo`}
            title="Mover para baixo"
            disabled={index === statuses.length - 1}
            onClick={() => void save({ ...item, position: index + 1 }, item.name)}
          >
            <ArrowDown size={14} />
          </Button>
          <Button
            variant="destructive"
            className="settings-icon-button"
            type="button"
            aria-label={`Excluir status ${item.name}`}
            title="Excluir status"
            disabled={item.isInitial || item.isCompleted || item.isCancelled}
            onClick={() => void remove(item)}
          >
            <Trash2 size={14} />
          </Button>
        </div>
      ))}
      <form
        className="status-create-row"
        onSubmit={(e) => {
          e.preventDefault()
          void save({ name, color, position: statuses.length }).then(() => setName(''))
        }}
      >
        <Input
          aria-label="Nome do novo status"
          placeholder="Novo status"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <ColorPicker label="Cor do novo status" value={color} onChange={setColor} />
        <Button variant="primary" className="settings-add-button" type="submit">
          <CirclePlus size={14} /> Adicionar
        </Button>
      </form>
      {error && (
        <p className="task-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
