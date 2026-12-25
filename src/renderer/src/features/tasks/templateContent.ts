import type { TaskTemplate, TaskTemplateContent } from '../../../../shared/task'

/** Troca o mural; vazio, a chave sai, como em quem nunca teve um. */
export function withBoard(
  content: TaskTemplateContent,
  board: TaskTemplateContent['board']
): TaskTemplateContent {
  const next = { ...content }
  if (board?.items.length) next.board = board
  else delete next.board
  return next
}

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
    subtasks: template.subtasks.map(({ title }) => ({ title })),
    ...(template.board?.items.length ? { board: template.board } : {})
  }
}
