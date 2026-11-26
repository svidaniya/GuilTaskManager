import {
  MAX_TASK_TITLE_LENGTH,
  MAX_TASK_DESCRIPTION_LENGTH,
  MAX_TEMPLATE_SUBTASKS,
  MAX_SCHEDULE_DAY_OFFSET,
  MAX_SCHEDULE_ELAPSED_MINUTES
} from '../shared/config'
import * as v from './validation'
import {
  taskPriorities,
  routineFrequencies,
  routineFrequencyUnits,
  routineItemStatuses,
  type TaskTemplateContent,
  type RoutineItem,
  type RoutineItemStatus
} from '../shared/task'

export function tagIds(value: unknown): string[] {
  if (!Array.isArray(value)) v.invalid('Informe uma lista de tags.')
  return value.map(v.uuid)
}
export function subtasks(value: unknown): { title: string }[] {
  if (!Array.isArray(value) || value.length > MAX_TEMPLATE_SUBTASKS)
    v.invalid(`Informe até ${MAX_TEMPLATE_SUBTASKS} subtarefas.`)
  return value.map((item) =>
    v.body<{ title: string }>(item, { title: v.text(MAX_TASK_TITLE_LENGTH) }, ['title'])
  )
}
export function clock(value: unknown): string {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    v.invalid('Horário inválido; use HH:mm.')
  return value
}
export const contentFields = {
  title: v.text(MAX_TASK_TITLE_LENGTH),
  description: v.text(MAX_TASK_DESCRIPTION_LENGTH, true),
  priority: v.nullable(v.choice(taskPriorities)),
  estimatedSeconds: v.nullable(v.integer()),
  tagIds,
  subtasks,
  startScheduleMode: v.nullable(v.choice(['fixed', 'after'] as const)),
  startDayOffset: v.nullable(v.integer(0, MAX_SCHEDULE_DAY_OFFSET)),
  startFixedTime: v.nullable(clock),
  startElapsedMinutes: v.nullable(v.integer(0, MAX_SCHEDULE_ELAPSED_MINUTES)),
  dueScheduleMode: v.nullable(v.choice(['fixed', 'after'] as const)),
  dueDayOffset: v.nullable(v.integer(0, MAX_SCHEDULE_DAY_OFFSET)),
  dueFixedTime: v.nullable(clock),
  dueElapsedMinutes: v.nullable(v.integer(0, MAX_SCHEDULE_ELAPSED_MINUTES))
}
function iso(value: unknown): string {
  return v.date(value).toISOString()
}
export function routineItems(value: unknown): RoutineItem[] {
  if (!Array.isArray(value)) v.invalid('Informe uma lista de itens.')
  const fields = {
    id: v.uuid,
    content: (item: unknown) =>
      v.body<TaskTemplateContent>(item, contentFields, Object.keys(contentFields)),
    frequency: v.choice(routineFrequencies),
    interval: v.integer(1),
    unit: v.choice(routineFrequencyUnits),
    weekdays: (days: unknown) => {
      if (!Array.isArray(days)) v.invalid('Informe os dias da semana.')
      return [...new Set(days.map(v.integer(0, 6)))]
    },
    dailyTime: clock,
    taskStartTime: clock,
    taskDueTime: clock,
    status: v.choice(routineItemStatuses),
    nextRunAt: v.nullable(iso),
    addedAt: iso
  }
  return value.map((item) =>
    v.body<RoutineItem>(item, fields, [
      'id',
      'content',
      'frequency',
      'interval',
      'unit',
      'weekdays',
      'dailyTime',
      'status',
      'nextRunAt',
      'addedAt'
    ])
  )
}
export function pausedItemStates(value: unknown): Record<string, RoutineItemStatus> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    v.invalid('Estados de pausa inválidos.')
  return Object.fromEntries(
    Object.entries(value).map(([id, status]) => [v.uuid(id), v.choice(routineItemStatuses)(status)])
  )
}
