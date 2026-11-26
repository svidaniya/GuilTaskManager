import * as v from './validation'
import {
  taskPriorities,
  type TaskTemplateContent,
  type RoutineItem,
  type RoutineItemStatus
} from '../shared/task'

export function tagIds(value: unknown): string[] {
  if (!Array.isArray(value)) v.invalid('Informe uma lista de tags.')
  return value.map(v.uuid)
}
export function subtasks(value: unknown): { title: string }[] {
  if (!Array.isArray(value) || value.length > 500) v.invalid('Informe até 500 subtarefas.')
  return value.map((item) => v.body<{ title: string }>(item, { title: v.text(500) }, ['title']))
}
export function clock(value: unknown): string {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
    v.invalid('Horário inválido; use HH:mm.')
  return value
}
export const contentFields = {
  title: v.text(500),
  description: v.text(10000, true),
  priority: v.nullable(v.choice(taskPriorities)),
  estimatedSeconds: v.nullable(v.integer()),
  tagIds,
  subtasks,
  startScheduleMode: v.nullable(v.choice(['fixed', 'after'] as const)),
  startDayOffset: v.nullable(v.integer(0, 36500)),
  startFixedTime: v.nullable(clock),
  startElapsedMinutes: v.nullable(v.integer(0, 1439)),
  dueScheduleMode: v.nullable(v.choice(['fixed', 'after'] as const)),
  dueDayOffset: v.nullable(v.integer(0, 36500)),
  dueFixedTime: v.nullable(clock),
  dueElapsedMinutes: v.nullable(v.integer(0, 1439))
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
    frequency: v.choice(['once', 'recurring'] as const),
    interval: v.integer(1),
    unit: v.choice(['minutes', 'hours', 'days', 'weekdays'] as const),
    weekdays: (days: unknown) => {
      if (!Array.isArray(days)) v.invalid('Informe os dias da semana.')
      return [...new Set(days.map(v.integer(0, 6)))]
    },
    dailyTime: clock,
    taskStartTime: clock,
    taskDueTime: clock,
    status: v.choice(['active', 'paused', 'ended', 'failed'] as const),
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
    Object.entries(value).map(([id, status]) => [
      v.uuid(id),
      v.choice(['active', 'paused', 'ended', 'failed'] as const)(status)
    ])
  )
}
