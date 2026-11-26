import { data as apiData } from '../../api/data'
import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, CirclePlus, RotateCcw, Trash2 } from 'lucide-react'
import type { TaskStatusDefinition } from '../../../../shared/task'
import { Button, ColorPicker, ContentSection, Input, SelectPicker } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'

export function StatusSettings(): React.JSX.Element {
  const [statuses, setStatuses] = useState<TaskStatusDefinition[]>([])
  const [confirmation, setConfirmation] = useState<{
    title: string
    message: string
    confirmLabel: string
    destructive?: boolean
    onConfirm: () => void
  } | null>(null)
  const [name, setName] = useState('')
  const [color, setColor] = useState('#8b7cf6')
  const [error, setError] = useState('')
  useEffect(() => {
    apiData.statuses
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
      setStatuses(await apiData.statuses.save(input, previous))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar o status.')
    }
  }
  async function remove(item: TaskStatusDefinition, replacement: string): Promise<void> {
    try {
      setStatuses(await apiData.statuses.delete(item.name, replacement))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível excluir o status.')
    }
  }
  async function reset(): Promise<void> {
    try {
      setStatuses(await apiData.statuses.reset())
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'N\u00e3o foi poss\u00edvel restaurar os status.')
    }
  }
  return (
    <>
      <ContentSection title="Status das tarefas" className="settings-content-section status-settings">
        <div className="status-settings-header">
          <p className="setting-description">
            Personalize nomes, cores, ordem e as funções especiais.
          </p>
          <Button
            variant="outline"
            className="status-reset-button"
            type="button"
            onClick={() =>
              setConfirmation({
                title: 'Restaurar status padrão?',
                message:
                  'Status personalizados comuns irão para Pendente; status personalizados de conclusão ou cancelamento serão mapeados para os equivalentes padrão. Tarefas e demais dados serão mantidos.',
                confirmLabel: 'Restaurar padrões',
                destructive: false,
                onConfirm: () => void reset()
              })
            }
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
              iconOnly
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
              iconOnly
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
              iconOnly
              aria-label={`Excluir status ${item.name}`}
              title="Excluir status"
              disabled={item.isInitial || item.isCompleted || item.isCancelled}
              onClick={() => {
                const replacement = statuses.find((other) => other.name !== item.name)?.name
                if (!replacement) return
                setConfirmation({
                  title: 'Excluir status?',
                  message: `Excluir o status “${item.name}”? As tarefas associadas serão mantidas e movidas para “${replacement}”.`,
                  confirmLabel: 'Excluir status',
                  onConfirm: () => void remove(item, replacement)
                })
              }}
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
      </ContentSection>
      {confirmation && (
        <ConfirmationDialog
          title={confirmation.title}
          message={confirmation.message}
          confirmLabel={confirmation.confirmLabel}
          destructive={confirmation.destructive}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => {
            const action = confirmation.onConfirm
            setConfirmation(null)
            action()
          }}
        />
      )}
    </>
  )
}
