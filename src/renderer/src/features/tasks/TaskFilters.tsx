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
import { displayName, tr } from '../../../../shared/i18n'

const dueDateOptions = [
  { value: 'overdue', label: tr('taskFilters.atrasadas') },
  { value: 'today', label: tr('taskFilters.comPrazoHoje') },
  { value: 'no-due-date', label: tr('taskFilters.semPrazo') }
]

function validateDuration(value: string, fieldLabel: string): string {
  if (!value.trim()) return ''
  try {
    parseDuration(value)
    return ''
  } catch {
    return tr('taskFilters.useFormatosComo1d2h', { fieldLabel })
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
    { value: NO_PRIORITY_FILTER, label: tr('preferencesContext.semPrioridade') }
  ]
  const [open, setOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const searching = searchOpen || Boolean(value.query)
  const anchorRef = useRef<HTMLDivElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)

  function update(next: Partial<TaskFiltersState>): void {
    onChange({ ...value, ...next })
  }

  const statusOptions = statuses.map((status) => ({
    value: status.name,
    label: displayName(status.name)
  }))
  const selectedDueDates = value.duePresets
  const estimateMinError = validateDuration(value.estimateMin, tr('taskFilters.estimativaMinima'))
  const estimateMaxError = validateDuration(value.estimateMax, tr('taskFilters.estimativaMaxima'))
  const trackedMinError = validateDuration(value.trackedMin, tr('taskFilters.tempoGastoMinimo'))
  const trackedMaxError = validateDuration(value.trackedMax, tr('taskFilters.tempoGastoMaximo'))
  const dueRangeError =
    value.dueFrom && value.dueTo && new Date(value.dueFrom) > new Date(value.dueTo)
      ? tr('taskFilters.aDataInicialDeveSer')
      : ''

  const chips: { key: string; label: string; remove: () => void }[] = []
  if (value.query.trim())
    chips.push({
      key: 'query',
      label: tr('taskFilters.busca', { v: value.query.trim() }),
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
      label: tr('taskFilters.prioridade', {
        v:
          priority === NO_PRIORITY_FILTER
            ? tr('preferencesContext.semPrioridade')
            : priorityLabel(priority)
      }),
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
      label: tr('taskFilters.data', { label }),
      remove: () => update({ duePresets: value.duePresets.filter((item) => item !== preset) })
    })
  })
  if (value.dueFrom)
    chips.push({
      key: 'dueFrom',
      label: tr('taskFilters.prazoApos', { v: dateLabel(value.dueFrom, humanDateOptions) }),
      remove: () => update({ dueFrom: '' })
    })
  if (value.dueTo)
    chips.push({
      key: 'dueTo',
      label: tr('taskFilters.prazoAte', { v: dateLabel(value.dueTo, humanDateOptions) }),
      remove: () => update({ dueTo: '' })
    })
  ;[
    ['estimateMin', 'Estimativa ≥', value.estimateMin],
    ['estimateMax', 'Estimativa ≤', value.estimateMax],
    ['trackedMin', tr('taskFilters.tempoGasto'), value.trackedMin],
    ['trackedMax', tr('taskFilters.tempoGasto2'), value.trackedMax]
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
      ? tr('taskFilters.aEstimativaMinimaDeveSer')
      : !trackedMinError &&
          !trackedMaxError &&
          isReversedDurationRange(value.trackedMin, value.trackedMax)
        ? tr('taskFilters.oTempoMinimoDeveSer')
        : ''

  return (
    <section className="task-filters" aria-label={tr('taskFilters.buscaEFiltrosDeTarefas')}>
      <div className="task-filter-toolbar task-command-bar">
        {searching ? (
          <div className="task-search-field">
            <Search size={15} aria-hidden="true" />
            <Input
              autoFocus
              aria-label={tr('taskFilters.buscarPorTituloOuDescricao')}
              placeholder={tr('taskFilters.buscarTarefas')}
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
          aria-label={searching ? tr('taskFilters.fecharBusca') : tr('taskFilters.buscarTarefas2')}
          title={searching ? tr('taskFilters.fecharBuscaEsc') : tr('taskFilters.buscarTarefas2')}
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
            aria-label={tr('taskFilters.filtros')}
            title={tr('taskFilters.filtros')}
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
              <div
                className="task-filter-popover"
                role="dialog"
                aria-label={tr('taskFilters.filtrosDeTarefas')}
              >
                <div className="task-filter-popover-heading">
                  <div>
                    <strong>{tr('taskFilters.filtrarTarefas')}</strong>
                    <span>{tr('taskFilters.combineCriteriosParaRefinarOs')}</span>
                  </div>
                  {activeFilterCount > 0 && (
                    <Button
                      variant="ghost"
                      type="button"
                      onClick={() => onChange({ ...EMPTY_TASK_FILTERS })}
                    >
                      {tr('taskFilters.limparFiltros')}
                    </Button>
                  )}
                </div>
                <div className="task-filter-grid">
                  <div className="form-field">
                    <span>Status</span>
                    <MultiSelectPicker
                      label={tr('taskFilters.filtrarPorStatus')}
                      placeholder={tr('taskFilters.todosOsStatus')}
                      options={statusOptions}
                      value={value.statuses}
                      onChange={(statuses) => update({ statuses })}
                    />
                  </div>
                  <div className="form-field">
                    <span>{tr('taskDetailsDialog.prioridade')}</span>
                    <MultiSelectPicker
                      label={tr('taskFilters.filtrarPorPrioridade')}
                      placeholder={tr('taskFilters.todasAsPrioridades')}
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
                      label={tr('taskFilters.filtrarPorTags')}
                    />
                  </div>
                  <div className="form-field task-filter-full-field">
                    <span>{tr('boardTypes.prazo')}</span>
                    <MultiSelectPicker
                      label={tr('taskFilters.filtrarPorPrazo')}
                      placeholder={tr('taskFilters.qualquerPrazo')}
                      options={dueDateOptions}
                      value={selectedDueDates}
                      onChange={(duePresets) =>
                        update({ duePresets: duePresets as TaskFiltersState['duePresets'] })
                      }
                    />
                  </div>
                  <div className="task-filter-date-range task-filter-full-field">
                    <div className="form-field">
                      <span>{tr('taskFilters.prazoAPartirDe')}</span>
                      <DateTimePicker
                        label={tr('taskFilters.filtrarPrazoAPartirDe')}
                        value={value.dueFrom}
                        onChange={(dueFrom) => update({ dueFrom })}
                      />
                    </div>
                    <div className="form-field">
                      <span>{tr('taskFilters.prazoAte2')}</span>
                      <DateTimePicker
                        label={tr('taskFilters.filtrarPrazoAte')}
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
                    title={tr('taskDetailsDialog.estimativa')}
                    minimumLabel={tr('taskFilters.minima')}
                    maximumLabel={tr('taskFilters.maxima')}
                    minimum={value.estimateMin}
                    maximum={value.estimateMax}
                    minimumError={estimateMinError}
                    maximumError={estimateMaxError}
                    onMinimumChange={(estimateMin) => update({ estimateMin })}
                    onMaximumChange={(estimateMax) => update({ estimateMax })}
                  />
                  <DurationRange
                    title={tr('taskFilters.tempoGasto3')}
                    minimumLabel={tr('taskFilters.minimo')}
                    maximumLabel={tr('taskFilters.maximo')}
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
        <div className="task-active-filters" aria-label={tr('taskFilters.filtrosAtivos')}>
          {chips.map((chip) => (
            <button
              key={chip.key}
              className="task-active-filter-chip"
              type="button"
              aria-label={tr('taskFilters.remover', { label: chip.label })}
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
