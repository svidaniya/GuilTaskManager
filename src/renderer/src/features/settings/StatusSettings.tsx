import { data as apiData } from '../../api/data'
import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, CirclePlus, RotateCcw, Trash2 } from 'lucide-react'
import type { TaskStatusDefinition } from '../../../../shared/task'
import { Button, ColorPicker, ContentSection, Input, SelectPicker } from '../../components/ui'
import { ConfirmationDialog } from '../../components/ConfirmationDialog'
import { tr } from '../../../../shared/i18n'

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
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : tr('statusSettings.falhaAoCarregarStatus'))
      )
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
      setError(e instanceof Error ? e.message : tr('statusSettings.naoFoiPossivelSalvarO'))
    }
  }
  async function remove(item: TaskStatusDefinition, replacement: string): Promise<void> {
    try {
      setStatuses(await apiData.statuses.delete(item.name, replacement))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('statusSettings.naoFoiPossivelExcluirO'))
    }
  }
  async function reset(): Promise<void> {
    try {
      setStatuses(await apiData.statuses.reset())
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('statusSettings.naoFoiPossivelRestaurarOs'))
    }
  }
  return (
    <>
      <ContentSection
        title={tr('statusSettings.statusDasTarefas')}
        className="settings-content-section status-settings"
      >
        <div className="status-settings-header">
          <p className="setting-description">{tr('statusSettings.personalizeNomesCoresOrdemE')}</p>
          <Button
            variant="outline"
            className="status-reset-button"
            type="button"
            onClick={() =>
              setConfirmation({
                title: tr('statusSettings.restaurarStatusPadrao'),
                message: tr('statusSettings.statusPersonalizadosComunsIraoPara'),
                confirmLabel: tr('prioritySettings.restaurarPadroes'),
                destructive: false,
                onConfirm: () => void reset()
              })
            }
          >
            <RotateCcw size={13} /> {tr('prioritySettings.restaurarPadroes')}
          </Button>
        </div>
        {statuses.map((item, index) => (
          <div className="status-setting-row" key={item.name}>
            <Input
              aria-label={tr('statusSettings.nomeDoStatus', { name: item.name })}
              maxLength={40}
              defaultValue={item.name}
              onBlur={(e) => {
                if (e.target.value.trim() !== item.name)
                  void save({ ...item, name: e.target.value.trim() }, item.name)
              }}
            />
            <ColorPicker
              label={tr('statusSettings.corDe', { name: item.name })}
              value={item.color}
              onChange={(color) => void save({ ...item, color }, item.name)}
            />
            <SelectPicker
              label={tr('statusSettings.funcaoDe', { name: item.name })}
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
                { value: 'initial', label: tr('statusSettings.inicial') },
                { value: 'completed', label: tr('statusSettings.conclusao') },
                { value: 'cancelled', label: tr('statusSettings.cancelamento') }
              ]}
            />
            <Button
              variant="ghost"
              className="settings-icon-button"
              type="button"
              iconOnly
              aria-label={tr('statusSettings.moverParaCima', { name: item.name })}
              title={tr('statusSettings.moverParaCima2')}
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
              aria-label={tr('statusSettings.moverParaBaixo', { name: item.name })}
              title={tr('statusSettings.moverParaBaixo2')}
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
              aria-label={tr('statusSettings.excluirStatus', { name: item.name })}
              title={tr('statusSettings.excluirStatus2')}
              disabled={item.isInitial || item.isCompleted || item.isCancelled}
              onClick={() => {
                const replacement = statuses.find((other) => other.name !== item.name)?.name
                if (!replacement) return
                setConfirmation({
                  title: tr('statusSettings.excluirStatus3'),
                  message: tr('statusSettings.excluirOStatusAsTarefas', {
                    name: item.name,
                    replacement
                  }),
                  confirmLabel: tr('statusSettings.excluirStatus2'),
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
            aria-label={tr('statusSettings.nomeDoNovoStatus')}
            placeholder={tr('statusSettings.novoStatus')}
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <ColorPicker
            label={tr('statusSettings.corDoNovoStatus')}
            value={color}
            onChange={setColor}
          />
          <Button variant="primary" className="settings-add-button" type="submit">
            <CirclePlus size={14} /> {tr('statusSettings.adicionar')}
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
