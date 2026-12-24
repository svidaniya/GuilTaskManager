import { usePreferences, usePriorityLabel } from '../settings/preferencesContext'
import { PRIORITIES } from '../../../../shared/preferences'
import { useRef, useState } from 'react'
import { Filter, Search, X } from 'lucide-react'
import type { TaskStatusDefinition, Tag } from '../../../../shared/task'
import {
  Button,
  AdaptivePopover,
  DateTimePicker,
  Input,
  MultiSelectPicker,
  TagMultiSelect
} from '../../components/ui'
import { formatDateTime, parseDuration } from './taskUtils'
import { EMPTY_TASK_FILTERS, NO_PRIORITY_FILTER, type TaskFiltersState } from './filterTasks'

const dueDateOptions = [
  { value: 'overdue', label: 'Atrasadas' },
  { value: 'today', label: 'Com prazo hoje' },
  { value: 'no-due-date', label: 'Sem prazo' }
]

function validateDuration(value: string, fieldLabel: string): string {
  if (!value.trim()) return ''
  try {
    parseDuration(value)
    return ''
  } catch {
    return `${fieldLabel}: use formatos como 1d 2h 30m.`
  }
}

function isReversedDurationRange(minimum: string, maximum: string): boolean {
  if (!minimum.trim() || !maximum.trim()) return false
  try {
    const minimumSeconds = parseDuration(minimum)
    const maximumSeconds = parseDuration(maximum)
    return minimumSeconds !== null && maximumSeconds !== null && minimumSeconds > maximumSeconds
  } catch {
    return false
  }
}

function dateLabel(value: string, options: { enabled: boolean; range: number }): string {
  if (!value) return ''
  return formatDateTime(value, options)
}

export function TaskFilters({
  value,
  onChange,
  statuses,
  tags,
  children
}: {
  /** Formulário de nova tarefa; divide a barra com a busca e os filtros. */
  children: React.ReactNode
  value: TaskFiltersState
  onChange: (filters: TaskFiltersState) => void
  statuses: TaskStatusDefinition[]
  tags: Tag[]
}): React.JSX.Element {
  const priorityLabel = usePriorityLabel()
  const { preferences } = usePreferences()
  const humanDateOptions = {
    enabled: preferences.humanDateLabels,
    range: preferences.humanDateRange
  }
  const priorityOptions = [
    ...PRIORITIES.map((id) => ({ value: id, label: priorityLabel(id) })),
    { value: NO_PRIORITY_FILTER, label: 'Sem prioridade' }
  ]
  const [open, setOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const searching = searchOpen || Boolean(value.query)
  const anchorRef = useRef<HTMLDivElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)

  function update(next: Partial<TaskFiltersState>): void {
    onChange({ ...value, ...next })
  }

  const statusOptions = statuses.map((status) => ({ value: status.name, label: status.name }))
  const selectedDueDates = value.duePresets
  const estimateMinError = validateDuration(value.estimateMin, 'Estimativa mínima')
  const estimateMaxError = validateDuration(value.estimateMax, 'Estimativa máxima')
  const trackedMinError = validateDuration(value.trackedMin, 'Tempo gasto mínimo')
  const trackedMaxError = validateDuration(value.trackedMax, 'Tempo gasto máximo')
  const dueRangeError =
    value.dueFrom && value.dueTo && new Date(value.dueFrom) > new Date(value.dueTo)
      ? 'A data inicial deve ser anterior à data final.'
      : ''

  const chips: { key: string; label: string; remove: () => void }[] = []
  if (value.query.trim())
    chips.push({
      key: 'query',
      label: `Busca: ${value.query.trim()}`,
      remove: () => update({ query: '' })
    })
  value.statuses.forEach((status) =>
    chips.push({
      key: `status:${status}`,
      label: `Status: ${status}`,
      remove: () => update({ statuses: value.statuses.filter((item) => item !== status) })
    })
  )
  value.priorities.forEach((priority) =>
    chips.push({
      key: `priority:${priority}`,
      label: `Prioridade: ${priority === NO_PRIORITY_FILTER ? 'Sem prioridade' : priorityLabel(priority)}`,
      remove: () => update({ priorities: value.priorities.filter((item) => item !== priority) })
    })
  )
  value.tagIds.forEach((id) => {
    const tag = tags.find((item) => item.id === id)
    if (tag)
      chips.push({
        key: `tag:${id}`,
        label: `Tag: ${tag.name}`,
        remove: () => update({ tagIds: value.tagIds.filter((item) => item !== id) })
      })
  })
  value.duePresets.forEach((preset) => {
    const label = dueDateOptions.find((option) => option.value === preset)?.label ?? preset
    chips.push({
      key: `due:${preset}`,
      label: `Data: ${label}`,
      remove: () => update({ duePresets: value.duePresets.filter((item) => item !== preset) })
    })
  })
  if (value.dueFrom)
    chips.push({
      key: 'dueFrom',
      label: `Prazo após: ${dateLabel(value.dueFrom, humanDateOptions)}`,
      remove: () => update({ dueFrom: '' })
    })
  if (value.dueTo)
    chips.push({
      key: 'dueTo',
      label: `Prazo até: ${dateLabel(value.dueTo, humanDateOptions)}`,
      remove: () => update({ dueTo: '' })
    })
  ;[
    ['estimateMin', 'Estimativa ≥', value.estimateMin],
    ['estimateMax', 'Estimativa ≤', value.estimateMax],
    ['trackedMin', 'Tempo gasto ≥', value.trackedMin],
    ['trackedMax', 'Tempo gasto ≤', value.trackedMax]
  ].forEach(([key, label, filterValue]) => {
    if (filterValue)
      chips.push({
        key,
        label: `${label}: ${filterValue}`,
        remove: () => update({ [key]: '' })
      })
  })

  const activeFilterCount = chips.length
  const durationRangeError =
    !estimateMinError &&
    !estimateMaxError &&
    isReversedDurationRange(value.estimateMin, value.estimateMax)
      ? 'A estimativa mínima deve ser menor ou igual à máxima.'
      : !trackedMinError &&
          !trackedMaxError &&
          isReversedDurationRange(value.trackedMin, value.trackedMax)
        ? 'O tempo mínimo deve ser menor ou igual ao máximo.'
        : ''

  return (
    <section className="task-filters" aria-label="Busca e filtros de tarefas">
      <div className="task-filter-toolbar task-command-bar">
        {searching ? (
          <div className="task-search-field">
            <Search size={15} aria-hidden="true" />
            <Input
              autoFocus
              aria-label="Buscar por título ou descrição"
              placeholder="Buscar tarefas..."
              value={value.query}
              onChange={(event) => update({ query: event.target.value })}
              onKeyDown={(event) => {
                if (event.key !== 'Escape') return
                update({ query: '' })
                setSearchOpen(false)
              }}
            />
          </div>
        ) : (
          children
        )}
        <Button
          variant="ghost"
          iconOnly
          type="button"
          className={`task-search-toggle${value.query ? ' has-filters' : ''}`}
          aria-label={searching ? 'Fechar busca' : 'Buscar tarefas'}
          title={searching ? 'Fechar busca (Esc)' : 'Buscar tarefas'}
          onClick={() => {
            if (searching) update({ query: '' })
            setSearchOpen(!searching)
          }}
        >
          {searching ? <X size={14} /> : <Search size={14} />}
        </Button>
        <div className="task-filter-popover-anchor" ref={anchorRef}>
          <Button
            variant={open || activeFilterCount ? 'outline' : 'ghost'}
            className={`task-filter-trigger${activeFilterCount ? ' has-filters' : ''}`}
            type="button"
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label="Filtros"
            title="Filtros"
            onClick={() => setOpen((current) => !current)}
          >
            <Filter size={14} />
            {activeFilterCount > 0 && <span>{activeFilterCount}</span>}
          </Button>
          {open && (
            <AdaptivePopover
              anchorRef={anchorRef}
              containerRef={popoverRef}
              onDismiss={() => setOpen(false)}
            >
              <div className="task-filter-popover" role="dialog" aria-label="Filtros de tarefas">
                <div className="task-filter-popover-heading">
                  <div>
                    <strong>Filtrar tarefas</strong>
                    <span>Combine critérios para refinar os resultados</span>
                  </div>
                  {activeFilterCount > 0 && (
                    <Button
                      variant="ghost"
                      type="button"
                      onClick={() => onChange({ ...EMPTY_TASK_FILTERS })}
                    >
                      Limpar filtros
                    </Button>
                  )}
                </div>
                <div className="task-filter-grid">
                  <div className="form-field">
                    <span>Status</span>
                    <MultiSelectPicker
                      label="Filtrar por status"
                      placeholder="Todos os status"
                      options={statusOptions}
                      value={value.statuses}
                      onChange={(statuses) => update({ statuses })}
                    />
                  </div>
                  <div className="form-field">
                    <span>Prioridade</span>
                    <MultiSelectPicker
                      label="Filtrar por prioridade"
                      placeholder="Todas as prioridades"
                      options={priorityOptions}
                      value={value.priorities}
                      onChange={(priorities) => update({ priorities })}
                    />
                  </div>
                  <div className="form-field task-filter-full-field">
                    <span>Tags</span>
                    <TagMultiSelect
                      tags={tags}
                      value={value.tagIds}
                      onChange={(tagIds) => update({ tagIds })}
                      maxSelected={tags.length}
                      label="Filtrar por tags"
                    />
                  </div>
                  <div className="form-field task-filter-full-field">
                    <span>Prazo</span>
                    <MultiSelectPicker
                      label="Filtrar por prazo"
                      placeholder="Qualquer prazo"
                      options={dueDateOptions}
                      value={selectedDueDates}
                      onChange={(duePresets) =>
                        update({ duePresets: duePresets as TaskFiltersState['duePresets'] })
                      }
                    />
                  </div>
                  <div className="task-filter-date-range task-filter-full-field">
                    <div className="form-field">
                      <span>Prazo a partir de</span>
                      <DateTimePicker
                        label="Filtrar prazo a partir de"
                        value={value.dueFrom}
                        onChange={(dueFrom) => update({ dueFrom })}
                      />
                    </div>
                    <div className="form-field">
                      <span>Prazo até</span>
                      <DateTimePicker
                        label="Filtrar prazo até"
                        value={value.dueTo}
                        onChange={(dueTo) => update({ dueTo })}
                      />
                    </div>
                  </div>
                  {dueRangeError && (
                    <p className="field-error task-filter-full-field" role="alert">
                      {dueRangeError}
                    </p>
                  )}
                  <DurationRange
                    title="Estimativa"
                    minimumLabel="Mínima"
                    maximumLabel="Máxima"
                    minimum={value.estimateMin}
                    maximum={value.estimateMax}
                    minimumError={estimateMinError}
                    maximumError={estimateMaxError}
                    onMinimumChange={(estimateMin) => update({ estimateMin })}
                    onMaximumChange={(estimateMax) => update({ estimateMax })}
                  />
                  <DurationRange
                    title="Tempo gasto"
                    minimumLabel="Mínimo"
                    maximumLabel="Máximo"
                    minimum={value.trackedMin}
                    maximum={value.trackedMax}
                    minimumError={trackedMinError}
                    maximumError={trackedMaxError}
                    onMinimumChange={(trackedMin) => update({ trackedMin })}
                    onMaximumChange={(trackedMax) => update({ trackedMax })}
                  />
                  {durationRangeError && (
                    <p className="field-error task-filter-full-field" role="alert">
                      {durationRangeError}
                    </p>
                  )}
                </div>
              </div>
            </AdaptivePopover>
          )}
        </div>
      </div>
      {chips.length > 0 && (
        <div className="task-active-filters" aria-label="Filtros ativos">
          {chips.map((chip) => (
            <button
              key={chip.key}
              className="task-active-filter-chip"
              type="button"
              aria-label={`Remover ${chip.label}`}
              onClick={chip.remove}
            >
              <span>{chip.label}</span>
              <X size={11} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

function DurationRange({
  title,
  minimumLabel,
  maximumLabel,
  minimum,
  maximum,
  minimumError,
  maximumError,
  onMinimumChange,
  onMaximumChange
}: {
  title: string
  minimumLabel: string
  maximumLabel: string
  minimum: string
  maximum: string
  minimumError: string
  maximumError: string
  onMinimumChange: (value: string) => void
  onMaximumChange: (value: string) => void
}): React.JSX.Element {
  return (
    <fieldset className="task-filter-duration-range">
      <legend>{title}</legend>
      <div>
        <label className="form-field">
          <span>{minimumLabel}</span>
          <Input
            aria-label={`${title} ${minimumLabel.toLocaleLowerCase('pt-BR')}`}
            placeholder="Ex.: 30m"
            value={minimum}
            onChange={(event) => onMinimumChange(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span>{maximumLabel}</span>
          <Input
            aria-label={`${title} ${maximumLabel.toLocaleLowerCase('pt-BR')}`}
            placeholder="Ex.: 4h"
            value={maximum}
            onChange={(event) => onMaximumChange(event.target.value)}
          />
        </label>
      </div>
      {minimumError && (
        <span className="field-error" role="alert">
          {minimumError}
        </span>
      )}
      {maximumError && (
        <span className="field-error" role="alert">
          {maximumError}
        </span>
      )}
    </fieldset>
  )
}
