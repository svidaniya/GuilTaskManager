import { DEFAULT_SCHEDULE_TIME, MINUTES_PER_DAY, MINUTES_PER_HOUR } from './config'

/** Relative minutes allow comparing template start and due schedules before instantiation. */
export function scheduleMinutes(
  mode: 'fixed' | 'after' | null | undefined,
  dayOffset: number | null | undefined,
  fixedTime: string | null | undefined,
  elapsedMinutes: number | null | undefined
): number | null {
  if (mode == null || dayOffset == null) return null
  if (mode === 'after') return dayOffset * MINUTES_PER_DAY + (elapsedMinutes ?? 0)
  const [hour, minute] = (fixedTime ?? DEFAULT_SCHEDULE_TIME).split(':').map(Number)
  return dayOffset * MINUTES_PER_DAY + hour * MINUTES_PER_HOUR + minute
}
