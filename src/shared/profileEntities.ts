export const PROFILE_ENTITY_KEYS = [
  'workspaces',
  'taskStatuses',
  'tags',
  'tasks',
  'taskBoards',
  'taskTags',
  'timeEntries',
  'timeAdjustments',
  'taskTemplates',
  'routines',
  'routineExecutions'
] as const

export type ProfileEntityKey = (typeof PROFILE_ENTITY_KEYS)[number]

export interface ProfileEntityMeta {
  key: ProfileEntityKey
  singular: string
  plural: string
  diffLabel: string
}

export const PROFILE_ENTITIES: readonly ProfileEntityMeta[] = [
  { key: 'workspaces', singular: 'workspace', plural: 'workspaces', diffLabel: 'Workspaces' },
  { key: 'taskStatuses', singular: 'status', plural: 'status', diffLabel: 'Status' },
  { key: 'tags', singular: 'tag', plural: 'tags', diffLabel: 'Tags' },
  { key: 'tasks', singular: 'tarefa', plural: 'tarefas', diffLabel: 'Tarefas' },
  { key: 'taskBoards', singular: 'mural', plural: 'murais', diffLabel: 'Murais' },
  {
    key: 'taskTags',
    singular: 'vínculo de tag',
    plural: 'vínculos de tags',
    diffLabel: 'Tags nas tarefas'
  },
  {
    key: 'timeEntries',
    singular: 'sessão de tempo',
    plural: 'sessões de tempo',
    diffLabel: 'Sessões de tempo'
  },
  {
    key: 'timeAdjustments',
    singular: 'ajuste de tempo',
    plural: 'ajustes de tempo',
    diffLabel: 'Ajustes de tempo'
  },
  {
    key: 'taskTemplates',
    singular: 'modelo',
    plural: 'modelos',
    diffLabel: 'Modelos de tarefa'
  },
  { key: 'routines', singular: 'rotina', plural: 'rotinas', diffLabel: 'Rotinas' },
  {
    key: 'routineExecutions',
    singular: 'execução de rotina',
    plural: 'execuções de rotina',
    diffLabel: 'Execuções de rotina'
  }
]

export const PROFILE_ENTITY_BY_KEY: Record<ProfileEntityKey, ProfileEntityMeta> =
  Object.fromEntries(PROFILE_ENTITIES.map((entity) => [entity.key, entity])) as Record<
    ProfileEntityKey,
    ProfileEntityMeta
  >
