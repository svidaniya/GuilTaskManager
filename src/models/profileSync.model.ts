import { atomic, database } from './database'
import { jsonInput } from './json'
import type { ProfileJson } from '../shared/profileSync'
import { defaultWorkspaceId, generalWorkspaceData } from './workspaceDefaults'

// Replaces every profile row inside one transaction: either the whole JSON is applied or nothing.
export async function replaceAll(data: ProfileJson): Promise<void> {
  await atomic(async () => {
    await database().routineExecution.deleteMany()
    await database().taskTag.deleteMany()
    await database().timeEntry.deleteMany()
    await database().timeAdjustment.deleteMany()
    await database().task.deleteMany()
    await database().tag.deleteMany()
    await database().taskTemplate.deleteMany()
    await database().taskRoutine.deleteMany()
    await database().taskStatus.deleteMany()
    await database().appSetting.deleteMany()
    await database().workspace.deleteMany()

    await database().workspace.create({ data: generalWorkspaceData() })
    await database().appSetting.createMany({
      data: Object.entries(data.settings).map(([key, value]) => ({ key, value: jsonInput(value) }))
    })
    await database().taskStatus.createMany({ data: data.taskStatuses })
    await database().tag.createMany({ data: data.tags })

    // Parent tasks must exist before their subtasks because parentTaskId is a foreign key.
    await database().task.createMany({
      data: data.tasks
        .filter((task) => task.parentTaskId === null)
        .map((task) => ({ ...task, workspaceId: defaultWorkspaceId() }))
    })
    await database().task.createMany({
      data: data.tasks
        .filter((task) => task.parentTaskId !== null)
        .map((task) => ({ ...task, workspaceId: defaultWorkspaceId() }))
    })

    await database().taskTag.createMany({ data: data.taskTags })
    await database().timeEntry.createMany({ data: data.timeEntries })
    await database().timeAdjustment.createMany({ data: data.timeAdjustments })
    await database().taskTemplate.createMany({
      data: data.taskTemplates.map(({ tagIds, subtasks, ...template }) => ({
        ...template,
        tagIds: jsonInput(tagIds),
        subtasks: jsonInput(subtasks)
      }))
    })
    await database().taskRoutine.createMany({
      data: data.routines.map(({ items, pausedItemStates, ...routine }) => ({
        ...routine,
        workspaceId: defaultWorkspaceId(),
        items: jsonInput(items),
        pausedItemStates: jsonInput(pausedItemStates)
      }))
    })
    await database().routineExecution.createMany({ data: data.routineExecutions })
  })
}
