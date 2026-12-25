import { MAX_TEMPLATE_NAME_LENGTH, DEFAULT_SCHEDULE_TIME } from '../shared/config'
import { scheduleMinutes } from '../shared/schedule'
import type { TaskTemplateContent, Task as WorkspaceTask } from '../shared/task'
import * as taskService from './task.service'
import * as taskLinks from './taskTag.service'
import * as workspace from './workspaceTask.service'
import * as model from '../models/taskTemplate.model'
import * as boards from '../models/taskBoard.model'
import { validateBoardContent } from '../shared/board'
import type { TaskTemplate } from '../models/taskTemplate.model'
import { atomic } from '../models/database'
import type { TaskTemplateData } from '../shared/api'
import { requireRecord } from '../shared/apiError'
import { existingTags, rule, uniqueName } from './rules'
import { tr } from '../shared/i18n'

export function findAll(
  filters: Parameters<typeof model.findAll>[0] = {}
): Promise<TaskTemplate[]> {
  return model.findAll(filters)
}
export async function findById(id: string): Promise<TaskTemplate> {
  return requireRecord(await model.findById(id))
}
export async function checkContent(data: Partial<TaskTemplateData>): Promise<void> {
  await existingTags(data.tagIds ?? [])
  const minutes = (prefix: 'start' | 'due'): number | null => {
    return scheduleMinutes(
      data[`${prefix}ScheduleMode`],
      data[`${prefix}DayOffset`],
      data[`${prefix}FixedTime`],
      data[`${prefix}ElapsedMinutes`]
    )
  }
  const start = minutes('start'),
    due = minutes('due')
  rule(start === null || due === null || due >= start, tr('taskTemplateService.oPrazoDoModeloDeve'))
}
export function create(data: TaskTemplateData): Promise<TaskTemplate> {
  return atomic(async () => {
    uniqueName(await model.findAll(), data.name)
    await checkContent(data)
    return model.create(data)
  })
}
export function update(id: string, data: Partial<TaskTemplateData>): Promise<TaskTemplate> {
  return atomic(async () => {
    const current = await findById(id)
    uniqueName(await model.findAll(), data.name ?? current.name, current.name)
    await checkContent({
      ...current,
      tagIds: current.tagIds as string[],
      subtasks: current.subtasks as { title: string }[],
      ...data,
      board: data.board
    })
    return model.update(id, data)
  })
}
export async function remove(id: string): Promise<TaskTemplate> {
  await findById(id)
  return model.remove(id)
}

export function duplicate(id: string): Promise<TaskTemplate> {
  return atomic(async () => {
    const original = await findById(id)
    const names = new Set((await findAll()).map((item) => item.name.toLocaleLowerCase('pt-BR')))
    const base = tr('taskTemplateService.copia', { name: original.name }).slice(
      0,
      MAX_TEMPLATE_NAME_LENGTH
    )
    let name = base,
      suffix = 2
    while (names.has(name.toLocaleLowerCase('pt-BR'))) {
      const ending = ` ${suffix++}`
      name = `${base.slice(0, MAX_TEMPLATE_NAME_LENGTH - ending.length)}${ending}`
    }
    return create({
      name,
      title: original.title,
      description: original.description,
      priority: original.priority,
      estimatedSeconds: original.estimatedSeconds,
      tagIds: original.tagIds as string[],
      subtasks: original.subtasks as { title: string }[],
      board: original.board ? validateBoardContent(original.board) : null,
      startScheduleMode: original.startScheduleMode,
      startDayOffset: original.startDayOffset,
      startFixedTime: original.startFixedTime,
      startElapsedMinutes: original.startElapsedMinutes,
      dueScheduleMode: original.dueScheduleMode,
      dueDayOffset: original.dueDayOffset,
      dueFixedTime: original.dueFixedTime,
      dueElapsedMinutes: original.dueElapsedMinutes
    })
  })
}
export function templateDate(
  mode: 'fixed' | 'after' | null,
  dayOffset: number | null,
  fixedTime: string | null,
  elapsedMinutes: number | null,
  usedAt: Date
): Date | null {
  if (mode === null || dayOffset === null) return null
  if (mode === 'after')
    return new Date(usedAt.getTime() + dayOffset * 86400000 + (elapsedMinutes ?? 0) * 60000)
  const date = new Date(usedAt)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + dayOffset)
  const [hours, minutes] = (fixedTime ?? DEFAULT_SCHEDULE_TIME).split(':').map(Number)
  date.setHours(hours, minutes, 0, 0)
  return date
}
export function instantiate(
  content: TaskTemplateContent,
  workspaceId: string,
  occurrenceAt = new Date()
): Promise<WorkspaceTask> {
  return atomic(async () => {
    await checkContent(content)
    const root = await taskService.create(
      {
        title: content.title,
        description: content.description,
        priority: content.priority,
        estimatedSeconds: content.estimatedSeconds,
        startAt: templateDate(
          content.startScheduleMode,
          content.startDayOffset,
          content.startFixedTime,
          content.startElapsedMinutes,
          occurrenceAt
        ),
        dueAt: templateDate(
          content.dueScheduleMode,
          content.dueDayOffset,
          content.dueFixedTime,
          content.dueElapsedMinutes,
          occurrenceAt
        )
      },
      workspaceId
    )
    for (const tagId of content.tagIds) await taskLinks.create({ taskId: root.id, tagId })
    for (const child of content.subtasks)
      await taskService.create({ title: child.title, parentTaskId: root.id }, workspaceId)
    if (content.board?.items.length) await boards.save(root.id, validateBoardContent(content.board))
    return workspace.findById(root.id)
  })
}
