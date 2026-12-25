import { routineFrequencies, routineFrequencyUnits, type RoutineItem } from '../shared/task'
import { scheduleMinutes } from '../shared/schedule'
import { tr } from '../shared/i18n'

export function normalizeItem(
  item: RoutineItem,
  oldItem: RoutineItem | undefined,
  anchor: Date
): RoutineItem {
  if (!item || typeof item.id !== 'string' || !item.id)
    throw new Error(tr('routineSchedule.identificadorDeItemInvalido'))
  const content = item.content
  if (!routineFrequencies.includes(item.frequency))
    throw new Error(tr('routineSchedule.selecioneAFrequenciaDoItem'))
  if (item.frequency === 'recurring' && (!Number.isSafeInteger(item.interval) || item.interval < 1))
    throw new Error(tr('routineSchedule.aFrequenciaRecorrenteDeveSer'))
  if (!routineFrequencyUnits.includes(item.unit))
    throw new Error(tr('routineSchedule.selecioneUmaUnidadeDeFrequencia'))
  const validateTime = (value: unknown, label: string): string => {
    if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
      throw new Error(tr('routineSchedule.oHorarioDeEInvalido', { label }))
    return value
  }
  const dailyTime = validateTime(item.dailyTime, tr('routineSchedule.execucao'))
  const weekdays = [...new Set(item.weekdays ?? [])].sort((left, right) => left - right)
  if (
    item.frequency === 'recurring' &&
    item.unit === 'weekdays' &&
    (!weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6))
  ) {
    throw new Error(tr('routineSchedule.selecioneAoMenosUmDia'))
  }
  const taskStart = scheduleMinutes(
    content.startScheduleMode,
    content.startDayOffset,
    content.startFixedTime,
    content.startElapsedMinutes
  )
  const taskDue = scheduleMinutes(
    content.dueScheduleMode,
    content.dueDayOffset,
    content.dueFixedTime,
    content.dueElapsedMinutes
  )
  if (taskStart !== null && taskDue !== null && taskDue < taskStart)
    throw new Error(tr('routineSchedule.oTerminoDaTarefaDeve'))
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
