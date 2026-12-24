import type { Tag, Task, TaskStatusDefinition, TimeTrackerState } from '../../../../shared/task'
import { data as apiData } from '../../api/data'
import { GENERAL_WORKSPACE_ID } from '../../../../shared/workspace'
import { resetWorkspaceFilters } from '../tasks/workspaceFilters'

export const MAX_CACHED_WORKSPACES = 8
export const MAX_CACHED_TASKS = 10_000
export const MAX_CACHED_ESTIMATED_BYTES = 35 * 1024 * 1024

export interface CachedWorkspaceData {
  tasks: Task[]
  statuses: TaskStatusDefinition[]
  tags: Tag[]
  tracker: TimeTrackerState
}

interface SharedWorkspaceData {
  statuses: TaskStatusDefinition[]
  tags: Tag[]
  tracker: TimeTrackerState
}

interface WorkspaceMetrics {
  tasks: number
  bytes: number
}

interface WorkspaceDataChange {
  workspaceId?: string
  trackerChanged?: boolean
}

type WorkspaceDataListener = (change: WorkspaceDataChange) => void

let generation = 0
const taskCache = new Map<string, Task[]>()
const metrics = new Map<string, WorkspaceMetrics>()
const versions = new Map<string, number>()
const protectedWorkspaceIds = new Set<string>()
const listeners = new Set<WorkspaceDataListener>()
let shared: SharedWorkspaceData | null = null
const inflight = new Map<string, Promise<void>>()

export function subscribeWorkspaceData(listener: WorkspaceDataListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notifyWorkspaceData(change: WorkspaceDataChange): void {
  for (const listener of listeners) listener(change)
}

function measureTasks(tasks: readonly Task[]): WorkspaceMetrics {
  let count = 0
  let characters = 0
  const visit = (items: readonly Task[]): void => {
    for (const task of items) {
      count += 1
      characters += task.title.length + task.description.length
      visit(task.subtasks)
    }
  }
  visit(tasks)
  // Approximate renderer footprint: object/field overhead plus UTF-16 text.
  return { tasks: count, bytes: count * 1024 + characters * 2 }
}

function touchWorkspace(workspaceId: string): void {
  const tasks = taskCache.get(workspaceId)
  if (tasks === undefined) return
  taskCache.delete(workspaceId)
  taskCache.set(workspaceId, tasks)
}

function enforceCacheLimits(): void {
  let totalTasks = 0
  let totalBytes = 0
  for (const item of metrics.values()) {
    totalTasks += item.tasks
    totalBytes += item.bytes
  }
  const exceeds = (): boolean =>
    taskCache.size > MAX_CACHED_WORKSPACES ||
    totalTasks > MAX_CACHED_TASKS ||
    totalBytes > MAX_CACHED_ESTIMATED_BYTES
  for (const workspaceId of [...taskCache.keys()]) {
    if (!exceeds()) break
    if (protectedWorkspaceIds.has(workspaceId)) continue
    const item = metrics.get(workspaceId)
    taskCache.delete(workspaceId)
    metrics.delete(workspaceId)
    if (item) {
      totalTasks -= item.tasks
      totalBytes -= item.bytes
    }
  }
}

function storeTasks(workspaceId: string, tasks: Task[]): void {
  taskCache.delete(workspaceId)
  taskCache.set(workspaceId, tasks)
  metrics.set(workspaceId, measureTasks(tasks))
  enforceCacheLimits()
  notifyWorkspaceData({ workspaceId })
}

export function setProtectedWorkspaceIds(workspaceIds: Iterable<string>): void {
  protectedWorkspaceIds.clear()
  for (const workspaceId of workspaceIds) {
    if (workspaceId) protectedWorkspaceIds.add(workspaceId)
  }
  enforceCacheLimits()
}

export function resetWorkspaceDataCache(): void {
  generation += 1
  resetWorkspaceFilters()
  taskCache.clear()
  metrics.clear()
  versions.clear()
  protectedWorkspaceIds.clear()
  shared = null
  inflight.clear()
}

export function hasCachedWorkspaceData(workspaceId: string): boolean {
  return taskCache.has(workspaceId) && shared !== null
}

export function getCachedWorkspaceData(workspaceId: string): CachedWorkspaceData | null {
  if (!shared) return null
  const tasks = taskCache.get(workspaceId)
  if (!tasks) return null
  touchWorkspace(workspaceId)
  return { tasks, ...shared }
}

export function ensureWorkspaceData(workspaceId: string): Promise<void> {
  if (hasCachedWorkspaceData(workspaceId)) {
    touchWorkspace(workspaceId)
    return Promise.resolve()
  }
  const existing = inflight.get(workspaceId)
  if (existing) return existing
  const requestGeneration = generation
  const requestVersion = versions.get(workspaceId) ?? 0
  const promise = Promise.all([
    apiData.tasks.listView(workspaceId),
    shared ? Promise.resolve(shared.statuses) : apiData.statuses.list(),
    shared ? Promise.resolve(shared.tags) : apiData.tags.list(),
    shared ? Promise.resolve(shared.tracker) : apiData.tracker.get()
  ])
    .then(([tasks, statuses, tags, tracker]) => {
      if (requestGeneration !== generation) return
      if (requestVersion !== (versions.get(workspaceId) ?? 0)) return
      shared = {
        statuses: shared?.statuses ?? statuses,
        tags: shared?.tags ?? tags,
        tracker: shared?.tracker ?? tracker
      }
      storeTasks(workspaceId, tasks)
    })
    .finally(() => {
      if (inflight.get(workspaceId) === promise) inflight.delete(workspaceId)
    })
  inflight.set(workspaceId, promise)
  return promise
}

export function seedWorkspaceData(workspaceId: string, tasks: Task[]): void {
  storeTasks(workspaceId, tasks)
}

export function setCachedTasks(workspaceId: string, tasks: Task[]): void {
  storeTasks(workspaceId, tasks)
}

export function removeCachedWorkspace(workspaceId: string): void {
  taskCache.delete(workspaceId)
  metrics.delete(workspaceId)
  // O Geral agrega os demais, então a cópia dele também fica velha.
  if (workspaceId !== GENERAL_WORKSPACE_ID) invalidateCachedWorkspace(GENERAL_WORKSPACE_ID)
}

export function invalidateCachedWorkspace(workspaceId: string): void {
  versions.set(workspaceId, (versions.get(workspaceId) ?? 0) + 1)
  taskCache.delete(workspaceId)
  metrics.delete(workspaceId)
  inflight.delete(workspaceId)
}

export function setCachedStatuses(statuses: TaskStatusDefinition[]): void {
  if (shared) shared = { ...shared, statuses }
}

export function setCachedTags(tags: Tag[]): void {
  if (shared) shared = { ...shared, tags }
}

export function setCachedTracker(tracker: TimeTrackerState): void {
  if (shared) shared = { ...shared, tracker }
  notifyWorkspaceData({ trackerChanged: true })
}

export function findCachedTaskWorkspaceId(taskId: string): string | null {
  const contains = (tasks: readonly Task[]): boolean =>
    tasks.some((task) => task.id === taskId || contains(task.subtasks))
  for (const tasks of taskCache.values()) {
    const found = tasks.find((task) => contains([task]))
    if (found) return found.workspaceId
  }
  return null
}
