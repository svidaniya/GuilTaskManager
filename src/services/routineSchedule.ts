import type { RoutineItem } from '../shared/task'

export function normalizeItem(
  item: RoutineItem,
  oldItem: RoutineItem | undefined,
  anchor: Date
): RoutineItem {
  if (!item || typeof item.id !== 'string' || !item.id)
    throw new Error('Identificador de item inválido.')
  const content = item.content
  if (item.frequency !== 'once' && item.frequency !== 'recurring')
    throw new Error('Selecione a frequência do item.')
  if (item.frequency === 'recurring' && (!Number.isSafeInteger(item.interval) || item.interval < 1))
    throw new Error('A frequência recorrente deve ser maior que zero.')
  if (!['minutes', 'hours', 'days', 'weekdays'].includes(item.unit))
    throw new Error('Selecione uma unidade de frequência válida.')
  const validateTime = (value: unknown, label: string): string => {
    if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
      throw new Error(`O horário de ${label} é inválido.`)
    return value
  }
  const dailyTime = validateTime(item.dailyTime, 'execução')
  const weekdays = [...new Set(item.weekdays ?? [])].sort((left, right) => left - right)
  if (
    item.frequency === 'recurring' &&
    item.unit === 'weekdays' &&
    (!weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6))
  ) {
    throw new Error('Selecione ao menos um dia da semana para o item.')
  }
  const scheduleMinute = (
    mode: 'fixed' | 'after' | null,
    dayOffset: number | null,
    fixedTime: string | null,
    elapsedMinutes: number | null
  ): number | null => {
    if (mode === null || dayOffset === null) return null
    if (mode === 'after') return dayOffset * 1440 + (elapsedMinutes ?? 0)
    const [hour, minute] = (fixedTime ?? '09:00').split(':').map(Number)
    return dayOffset * 1440 + hour * 60 + minute
  }
  const taskStart = scheduleMinute(
    content.startScheduleMode,
    content.startDayOffset,
    content.startFixedTime,
    content.startElapsedMinutes
  )
  const taskDue = scheduleMinute(
    content.dueScheduleMode,
    content.dueDayOffset,
    content.dueFixedTime,
    content.dueElapsedMinutes
  )
  if (taskStart !== null && taskDue !== null && taskDue < taskStart)
    throw new Error('O término da tarefa deve ser posterior ao início.')
  const changedFrequency =
    !oldItem ||
    oldItem.frequency !== item.frequency ||
    oldItem.interval !== item.interval ||
    oldItem.unit !== item.unit ||
    oldItem.dailyTime !== dailyTime ||
    (oldItem.weekdays ?? []).join(',') !== weekdays.join(',')
  const nextRunAt =
    oldItem && !changedFrequency && oldItem.nextRunAt
      ? oldItem.nextRunAt
      : nextItemOccurrence(item, anchor)
  return {
    ...item,
    content,
    dailyTime,
    weekdays,
    status: item.status || 'active',
    addedAt:
      oldItem?.addedAt ??
      (item.addedAt && Number.isFinite(new Date(item.addedAt).getTime())
        ? new Date(item.addedAt).toISOString()
        : new Date().toISOString()),
    nextRunAt:
      item.status === 'paused' || item.status === 'ended' ? (item.nextRunAt ?? null) : nextRunAt
  }
}

export function nextItemOccurrence(item: RoutineItem, after: Date): string | null {
  if (item.frequency === 'once') return new Date(after.getTime() + 60_000).toISOString()
  if (item.unit === 'minutes' || item.unit === 'hours') {
    const step = item.interval * (item.unit === 'hours' ? 3_600_000 : 60_000)
    return new Date(after.getTime() + step).toISOString()
  }
  const candidate = new Date(after)
  const [hours, minutes] = item.dailyTime.split(':').map(Number)
  if (item.unit === 'weekdays') {
    const selected = new Set(item.weekdays ?? [])
    for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
      const possible = new Date(after)
      possible.setDate(possible.getDate() + dayOffset)
      possible.setHours(hours, minutes, 0, 0)
      if (selected.has(possible.getDay()) && possible > after) return possible.toISOString()
    }
    return null
  }
  candidate.setHours(hours, minutes, 0, 0)
  if (candidate <= after) candidate.setDate(candidate.getDate() + item.interval)
  return candidate.toISOString()
}
