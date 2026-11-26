import type { TaskTemplate, TaskTemplateContent } from '../../../../shared/task'

export const emptyContent = (): TaskTemplateContent => ({
  title: '',
  description: '',
  estimatedSeconds: null,
  priority: null,
  tagIds: [],
  startScheduleMode: null,
  startDayOffset: null,
  startFixedTime: null,
  startElapsedMinutes: null,
  dueScheduleMode: null,
  dueDayOffset: null,
  dueFixedTime: null,
  dueElapsedMinutes: null,
  subtasks: []
})

export function copyTemplate(template: TaskTemplate): TaskTemplateContent {
  return {
    title: template.title,
    description: template.description,
    estimatedSeconds: template.estimatedSeconds,
    priority: template.priority,
    tagIds: [...template.tagIds],
    startScheduleMode: template.startScheduleMode,
    startDayOffset: template.startDayOffset,
    startFixedTime: template.startFixedTime,
    startElapsedMinutes: template.startElapsedMinutes,
    dueScheduleMode: template.dueScheduleMode,
    dueDayOffset: template.dueDayOffset,
    dueFixedTime: template.dueFixedTime,
    dueElapsedMinutes: template.dueElapsedMinutes,
    subtasks: template.subtasks.map(({ title }) => ({ title }))
  }
}
