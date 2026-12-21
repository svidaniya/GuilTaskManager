import type { JsonValue } from '../shared/api'
import type { ProfileJson } from '../shared/profileSync'
import type {
  SyncDiffGroup,
  SyncDiffGroupKey,
  SyncDiffItem,
  SyncPullDiffTotals
} from '../shared/sync'
import { profileEntities, type ProfileDiffLabelHelpers } from './profileEntities'

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    return left.every((value, index) => deepEqual(value, right[index]))
  }
  if (isRecord(left) && isRecord(right)) {
    const leftKeys = Object.keys(left)
    const rightKeys = Object.keys(right)
    if (leftKeys.length !== rightKeys.length) return false
    return leftKeys.every(
      (key) => Object.prototype.hasOwnProperty.call(right, key) && deepEqual(left[key], right[key])
    )
  }
  return false
}

function changedFields(before: JsonRecord, after: JsonRecord): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].filter((key) => !deepEqual(before[key], after[key]))
}

interface DiffResult<T> {
  added: SyncDiffItem[]
  removed: SyncDiffItem[]
  updated: SyncDiffItem[]
  unchanged: number
  items: T[]
}

function diffList<T>(
  current: T[],
  incoming: T[],
  getId: (item: T) => string,
  getLabel: (item: T) => string,
  getFields?: (before: T, after: T) => string[]
): DiffResult<T> {
  const currentById = new Map(current.map((item) => [getId(item), item]))
  const incomingById = new Map(incoming.map((item) => [getId(item), item]))
  const added: SyncDiffItem[] = []
  const removed: SyncDiffItem[] = []
  const updated: SyncDiffItem[] = []
  let unchanged = 0

  for (const [id, before] of currentById) {
    const after = incomingById.get(id)
    if (!after) {
      removed.push({ id, label: getLabel(before) })
      continue
    }
    if (deepEqual(before, after)) {
      unchanged += 1
      continue
    }
    updated.push({
      id,
      label: getLabel(after),
      fields: getFields
        ? getFields(before, after)
        : changedFields(before as JsonRecord, after as JsonRecord)
    })
  }

  for (const [id, after] of incomingById) {
    if (!currentById.has(id)) added.push({ id, label: getLabel(after) })
  }

  return { added, removed, updated, unchanged, items: [...incomingById.values()] }
}

function shortId(value: string): string {
  return value.length > 8 ? `${value.slice(0, 8)}…` : value
}

export function diffProfileJson(
  current: ProfileJson,
  incoming: ProfileJson
): { groups: SyncDiffGroup[]; totals: SyncPullDiffTotals } {
  const taskTitles = new Map<string, string>()
  for (const task of current.tasks) taskTitles.set(task.id, task.title)
  for (const task of incoming.tasks) taskTitles.set(task.id, task.title)
  const tagNames = new Map<string, string>()
  for (const tag of current.tags) tagNames.set(tag.id, tag.name)
  for (const tag of incoming.tags) tagNames.set(tag.id, tag.name)
  const routineItemTitles = new Map<string, string>()
  for (const routine of [...current.routines, ...incoming.routines])
    for (const item of routine.items) routineItemTitles.set(item.id, item.content.title)

  const helpers: ProfileDiffLabelHelpers = {
    taskReference: (taskId) =>
      taskTitles.get(taskId) ? `"${taskTitles.get(taskId)}"` : `Tarefa ${shortId(taskId)}`,
    tagReference: (tagId) =>
      tagNames.get(tagId) ? `"${tagNames.get(tagId)}"` : `Tag ${shortId(tagId)}`,
    routineItemTitle: (itemId) => routineItemTitles.get(itemId) ?? `Item ${shortId(itemId)}`,
    shortId
  }

  const groups: SyncDiffGroup[] = []
  const addGroup = <T>(
    key: SyncDiffGroupKey,
    label: string,
    result: Omit<DiffResult<T>, 'items'>
  ): void => {
    groups.push({
      key,
      label,
      added: result.added,
      removed: result.removed,
      updated: result.updated,
      unchanged: result.unchanged
    })
  }

  for (const entity of profileEntities) {
    addGroup(
      entity.key,
      entity.label,
      diffList(
        current[entity.key] as unknown[],
        incoming[entity.key] as unknown[],
        (item) => entity.diffId(item),
        (item) => entity.diffLabel(item, helpers)
      )
    )
  }

  type SettingEntry = { key: string; value: JsonValue }
  const settingEntries = (settings: Record<string, JsonValue>): SettingEntry[] =>
    Object.entries(settings).map(([key, value]) => ({ key, value }))
  addGroup(
    'settings',
    'Configurações',
    diffList(
      settingEntries(current.settings),
      settingEntries(incoming.settings),
      (setting) => setting.key,
      (setting) => (setting.key === 'app.preferences' ? 'Preferências do perfil' : setting.key),
      (before, after) =>
        isRecord(before.value) && isRecord(after.value)
          ? changedFields(before.value, after.value)
          : []
    )
  )

  const totals: SyncPullDiffTotals = { added: 0, removed: 0, updated: 0, unchanged: 0 }
  for (const group of groups) {
    totals.added += group.added.length
    totals.removed += group.removed.length
    totals.updated += group.updated.length
    totals.unchanged += group.unchanged
  }
  return { groups, totals }
}
