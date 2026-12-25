import { ApiError } from '../shared/apiError'
import { PROFILE_JSON_FORMAT_VERSION, GENERAL_WORKSPACE_TIMESTAMP } from '../shared/profileSync'
import { GENERAL_WORKSPACE, GENERAL_WORKSPACE_ID } from '../shared/workspace'
import { ROOT_KEYS, ROOT_KEYS_V2, asRecord, onlyKeys } from './profileValidation'

function withUniversalWorkspace(items: unknown): unknown {
  if (!Array.isArray(items)) return items
  return items.map((item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? { ...item, workspaceId: GENERAL_WORKSPACE_ID }
      : item
  )
}

const defaultWorkspace = {
  id: GENERAL_WORKSPACE_ID,
  name: GENERAL_WORKSPACE.name,
  icon: GENERAL_WORKSPACE.icon,
  description: GENERAL_WORKSPACE.description,
  isDefault: true,
  createdAt: GENERAL_WORKSPACE_TIMESTAMP,
  updatedAt: GENERAL_WORKSPACE_TIMESTAMP
}

const migrations: Record<number, (root: Record<string, unknown>) => Record<string, unknown>> = {
  1: (root) => ({
    ...root,
    formatVersion: 2,
    workspaces: [defaultWorkspace],
    tasks: withUniversalWorkspace(root.tasks),
    routines: withUniversalWorkspace(root.routines)
  }),
  // O formato 3 acrescenta o mural das tarefas.
  2: (root) => ({ ...root, formatVersion: 3, taskBoards: [] })
}

export function migrateProfileRoot(value: unknown): {
  root: Record<string, unknown>
  sourceVersion: number
} {
  const root = asRecord(value, 'Envie o JSON do perfil no corpo da requisição.')
  const rawVersion = root.formatVersion
  if (rawVersion === PROFILE_JSON_FORMAT_VERSION)
    return { root, sourceVersion: PROFILE_JSON_FORMAT_VERSION }
  if (
    typeof rawVersion === 'number' &&
    Number.isInteger(rawVersion) &&
    rawVersion > PROFILE_JSON_FORMAT_VERSION
  )
    throw new ApiError(
      400,
      'UNSUPPORTED_FORMAT_VERSION',
      `Este pacote foi criado por uma versão mais recente do GuiL (formato ${rawVersion}). Atualize o aplicativo para importar ou sincronizar. Nenhum dado foi alterado.`
    )
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1)
    throw new ApiError(
      400,
      'UNSUPPORTED_FORMAT_VERSION',
      `Formato de pacote inválido (versão recebida: ${String(rawVersion)}). Nenhum dado foi alterado.`
    )
  onlyKeys(root, rawVersion === 1 ? ROOT_KEYS : ROOT_KEYS_V2, 'JSON do perfil')
  let current = root
  for (let version = rawVersion; version < PROFILE_JSON_FORMAT_VERSION; version += 1) {
    const migrate = migrations[version]
    if (!migrate)
      throw new ApiError(
        400,
        'UNSUPPORTED_FORMAT_VERSION',
        `Não foi possível converter este pacote antigo (formato ${version}) para o formato atual. Nenhum dado foi alterado.`
      )
    current = migrate(current)
  }
  return { root: current, sourceVersion: rawVersion }
}
