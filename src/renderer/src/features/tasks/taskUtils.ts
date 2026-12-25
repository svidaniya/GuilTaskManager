import { language, tr } from '../../../../shared/i18n'
const TASK_DATE_PRESETS = [
  { id: 'today', label: tr('ganttBoard.hoje') },
  { id: 'later', label: tr('taskUtils.maisTarde') },
  { id: 'tomorrow', label: tr('taskUtils.amanha') },
  { id: 'weekend', label: tr('taskUtils.esteFinalDeSemana') },
  { id: 'nextWeek', label: tr('taskUtils.semanaQueVem') },
  { id: 'nextWeekend', label: tr('taskUtils.proximoFinalDeSemana') },
  { id: 'twoWeeks', label: '2 semanas' },
  { id: 'fourWeeks', label: '4 semanas' },
  { id: 'yesterday', label: tr('taskUtils.ontem') },
  { id: 'dayBeforeYesterday', label: tr('taskUtils.anteontem') },
  { id: 'lastWeek', label: tr('taskUtils.semanaPassada') },
  { id: 'twoWeeksAgo', label: tr('taskUtils.n2SemanasAtras') },
  { id: 'fourWeeksAgo', label: tr('taskUtils.n4SemanasAtras') }
] as const

export function getPresetDate(
  preset: string,
  field: 'start' | 'due',
  referenceTime = Date.now()
): string {
  let date = new Date(referenceTime)
  date.setSeconds(0, 0)
  const workHour = field === 'start' ? 9 : 17
  let isPastPreset = false
  const setWorkTime = (): void => {
    date.setHours(workHour, 0, 0, 0)
  }

  switch (preset) {
    case 'today':
      if (field === 'start') {
        date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15)
      } else {
        setWorkTime()
        if (date.getTime() <= referenceTime) date.setTime(referenceTime + 60 * 60 * 1000)
      }
      break
    case 'later':
      date.setTime(Date.now() + 60 * 60 * 1000)
      break
    case 'tomorrow':
      date.setDate(date.getDate() + 1)
      setWorkTime()
      break
    case 'weekend':
      date.setDate(date.getDate() + (date.getDay() === 0 ? 0 : (6 - date.getDay() + 7) % 7))
      setWorkTime()
      break
    case 'nextWeek':
      date.setDate(date.getDate() + ((8 - date.getDay()) % 7 || 7))
      setWorkTime()
      break
    case 'nextWeekend':
      date.setDate(date.getDate() + ((6 - date.getDay() + 7) % 7) + (date.getDay() === 0 ? 0 : 7))
      setWorkTime()
      break
    case 'twoWeeks':
      date.setDate(date.getDate() + 14)
      setWorkTime()
      break
    case 'fourWeeks':
      date.setDate(date.getDate() + 28)
      setWorkTime()
      break
    case 'yesterday':
      date.setDate(date.getDate() - 1)
      setWorkTime()
      isPastPreset = true
      break
    case 'dayBeforeYesterday':
      date.setDate(date.getDate() - 2)
      setWorkTime()
      isPastPreset = true
      break
    case 'lastWeek':
      date.setDate(date.getDate() - 7)
      setWorkTime()
      isPastPreset = true
      break
    case 'twoWeeksAgo':
      date.setDate(date.getDate() - 14)
      setWorkTime()
      isPastPreset = true
      break
    case 'fourWeeksAgo':
      date.setDate(date.getDate() - 28)
      setWorkTime()
      isPastPreset = true
      break
  }
  if (!isPastPreset && date.getTime() <= referenceTime) {
    date = new Date(referenceTime + (field === 'start' ? 15 : 60) * 60 * 1000)
    date.setSeconds(0, 0)
  }
  return dateToLocalInputValue(date)
}

export function getTaskDateQuickOptions(field: 'start' | 'due'): {
  label: string
  value: string
}[] {
  return TASK_DATE_PRESETS.map(({ id, label }) => ({
    label,
    value: getPresetDate(id, field)
  }))
}

export function dateToLocalInputValue(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 16)
}

export function toLocalDateTime(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

export function toIsoDateTime(value: string): string | null {
  return value ? new Date(value).toISOString() : null
}

export function formatDateTime(
  value: string,
  options: { enabled: boolean; range: number } = { enabled: true, range: 2 }
): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  if (options.enabled) {
    const startOfToday = new Date()
    startOfToday.setHours(0, 0, 0, 0)
    const startOfDate = new Date(date)
    startOfDate.setHours(0, 0, 0, 0)
    const difference = Math.round((startOfDate.getTime() - startOfToday.getTime()) / 86_400_000)

    if (difference >= -options.range && difference <= options.range) {
      let relativeLabel: string
      if (difference === 0) relativeLabel = tr('ganttBoard.hoje')
      else if (difference === -1) relativeLabel = tr('taskUtils.ontem')
      else if (difference === 1) relativeLabel = tr('taskUtils.amanha')
      else if (difference < 0) relativeLabel = tr('taskUtils.haDias', { v: Math.abs(difference) })
      else relativeLabel = tr('taskUtils.daquiADias', { difference })

      const time = new Intl.DateTimeFormat(language(), {
        hour: '2-digit',
        minute: '2-digit'
      }).format(date)
      return `${relativeLabel}, ${time}`
    }
  }

  return new Intl.DateTimeFormat(language(), { dateStyle: 'short', timeStyle: 'short' }).format(
    date
  )
}

export function isDueToday(value: string | null, reference: number = Date.now()): boolean {
  if (!value) return false
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return false
  const today = new Date(reference)
  return (
    date.getTime() >= reference &&
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
  )
}

export function parseDuration(value: string): number | null {
  const text = value.trim()
  if (!text) return null
  const tokens = /(\d+)\s*(d|h|m|s)/gi
  const multipliers: Record<string, number> = { d: 86400, h: 3600, m: 60, s: 1 }
  const units = new Set<string>()
  let seconds = 0
  let cursor = 0

  for (const match of text.matchAll(tokens)) {
    const index = match.index ?? 0
    if (text.slice(cursor, index).trim()) throw new Error(tr('taskUtils.useFormatosComo1d1h'))
    const unit = match[2].toLowerCase()
    if (units.has(unit)) throw new Error(tr('taskUtils.informeCadaUnidadeDeTempo'))
    units.add(unit)
    seconds += Number(match[1]) * multipliers[unit]
    if (!Number.isSafeInteger(seconds)) throw new Error(tr('taskUtils.aEstimativaInformadaEMuito'))
    cursor = index + match[0].length
  }

  if (!units.size || text.slice(cursor).trim()) {
    throw new Error(tr('taskUtils.useFormatosComo1d1h'))
  }
  return seconds
}

export function formatEstimate(totalSeconds: number | null): string {
  if (totalSeconds === null) return ''
  const values = [
    { unit: 'd', seconds: 86400 },
    { unit: 'h', seconds: 3600 },
    { unit: 'm', seconds: 60 },
    { unit: 's', seconds: 1 }
  ]
  let remaining = totalSeconds
  const parts: string[] = []
  for (const { unit, seconds } of values) {
    const count = Math.floor(remaining / seconds)
    if (count > 0) parts.push(`${count}${unit}`)
    remaining %= seconds
  }
  return parts.length ? parts.join(' ') : '0s'
}
