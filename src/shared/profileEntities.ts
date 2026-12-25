import { tr } from './i18n'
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
  {
    key: 'tasks',
    get singular() {
      return tr('profileDiffView.tarefa')
    },
    get plural() {
      return tr('kanbanBoard.tarefas')
    },
    get diffLabel() {
      return tr('homePage.tarefas')
    }
  },
  {
    key: 'taskBoards',
    get singular() {
      return tr('profileDiffView.mural')
    },
    plural: 'murais',
    get diffLabel() {
      return tr('profileEntities.murais')
    }
  },
  {
    key: 'taskTags',
    get singular() {
      return tr('profileEntities.vinculoDeTag')
    },
    get plural() {
      return tr('profileEntities.vinculosDeTags')
    },
    get diffLabel() {
      return tr('profileEntities.tagsNasTarefas')
    }
  },
  {
    key: 'timeEntries',
    get singular() {
      return tr('profileEntities.sessaoDeTempo')
    },
    get plural() {
      return tr('profileEntities.sessoesDeTempo')
    },
    get diffLabel() {
      return tr('profileEntities.sessoesDeTempo2')
    }
  },
  {
    key: 'timeAdjustments',
    get singular() {
      return tr('profileEntities.ajusteDeTempo')
    },
    get plural() {
      return tr('profileEntities.ajustesDeTempo')
    },
    get diffLabel() {
      return tr('profileEntities.ajustesDeTempo2')
    }
  },
  {
    key: 'taskTemplates',
    singular: 'modelo',
    plural: 'modelos',
    get diffLabel() {
      return tr('taskTemplatesDialog.modelosDeTarefa')
    }
  },
  {
    key: 'routines',
    singular: 'rotina',
    plural: 'rotinas',
    get diffLabel() {
      return tr('routinesPage.rotinas')
    }
  },
  {
    key: 'routineExecutions',
    get singular() {
      return tr('profileEntities.execucaoDeRotina')
    },
    get plural() {
      return tr('profileEntities.execucoesDeRotina')
    },
    get diffLabel() {
      return tr('profileEntities.execucoesDeRotina2')
    }
  }
]

export const PROFILE_ENTITY_BY_KEY: Record<ProfileEntityKey, ProfileEntityMeta> =
  Object.fromEntries(PROFILE_ENTITIES.map((entity) => [entity.key, entity])) as Record<
    ProfileEntityKey,
    ProfileEntityMeta
  >
