import { atomic } from '../models/database'
import * as model from '../models/workspace.model'
import * as settingsModel from '../models/appSetting.model'
import * as settings from './appSetting.service'
import { defaultWorkspaceId } from '../models/workspaceDefaults'
import { conflict, rule, uniqueName } from './rules'
import { requireRecord } from '../shared/apiError'
import { MAX_WORKSPACE_DESCRIPTION_LENGTH, MAX_WORKSPACE_NAME_LENGTH } from '../shared/config'
import {
  ACTIVE_WORKSPACE_SETTING_KEY,
  GENERAL_WORKSPACE_ID,
  workspaceIcons,
  type WorkspaceDeleteResult,
  type WorkspaceIcon,
  type WorkspaceInput,
  type WorkspaceList,
  type WorkspaceSelection,
  type WorkspaceSummary
} from '../shared/workspace'
import { tr } from '../shared/i18n'

function normalizeIcon(icon: unknown): WorkspaceIcon {
  rule(
    typeof icon === 'string' && workspaceIcons.includes(icon as WorkspaceIcon),
    tr('workspaceService.selecioneUmIconeValido')
  )
  return icon as WorkspaceIcon
}

function normalizeInput(
  data: Partial<WorkspaceInput>,
  current?: model.Workspace
): { name: string; icon: WorkspaceIcon; description: string } {
  const name = (data.name ?? current?.name ?? '').trim()
  rule(name.length > 0, tr('workspaceDialog.informeUmTituloParaO'))
  rule(
    name.length <= MAX_WORKSPACE_NAME_LENGTH,
    tr('workspaceService.oTituloDeveTerNo', { MAX_WORKSPACE_NAME_LENGTH })
  )
  const icon = normalizeIcon(data.icon ?? current?.icon)
  const description = (data.description ?? current?.description ?? '').trim()
  rule(
    description.length <= MAX_WORKSPACE_DESCRIPTION_LENGTH,
    tr('workspaceService.aDescricaoDeveTerNo', { MAX_WORKSPACE_DESCRIPTION_LENGTH })
  )
  return { name, icon, description }
}

async function toSummary(workspace: model.Workspace): Promise<WorkspaceSummary> {
  const [taskCount, routineCount] = await Promise.all([
    model.countTasks(workspace.id),
    model.countRoutines(workspace.id)
  ])
  return {
    id: workspace.id,
    name: workspace.name,
    icon: workspace.icon as WorkspaceIcon,
    description: workspace.description,
    isDefault: workspace.isDefault,
    taskCount,
    routineCount,
    createdAt: workspace.createdAt.toISOString(),
    updatedAt: workspace.updatedAt.toISOString()
  }
}

async function storedActiveId(): Promise<string | null> {
  const record = await settingsModel.findById(ACTIVE_WORKSPACE_SETTING_KEY)
  return typeof record?.value === 'string' ? record.value : null
}

async function writeActiveId(id: string): Promise<void> {
  await settings.setValue(ACTIVE_WORKSPACE_SETTING_KEY, id)
}

async function resolveActiveId(workspaces: model.Workspace[]): Promise<string> {
  const stored = await storedActiveId()
  const active =
    stored && workspaces.some((workspace) => workspace.id === stored)
      ? stored
      : defaultWorkspaceId()
  if (stored !== active) await writeActiveId(active)
  return active
}

export async function findAll(): Promise<WorkspaceList> {
  const workspaces = await model.findAll()
  const activeWorkspaceId = await resolveActiveId(workspaces)
  return {
    workspaces: await Promise.all(workspaces.map(toSummary)),
    activeWorkspaceId
  }
}

function assertCustom(workspace: model.Workspace, action: 'edit' | 'delete'): void {
  if (workspace.isDefault || workspace.id === GENERAL_WORKSPACE_ID)
    conflict(
      tr('workspaceService.oWorkspaceGeralEPadrao', {
        action: action === 'edit' ? tr('defaults.editedAction') : tr('workspaceService.excluido')
      })
    )
}

async function assertUnused(workspace: model.Workspace, action: 'edit' | 'delete'): Promise<void> {
  const routineCount = await model.countRoutines(workspace.id)
  if (routineCount > 0)
    conflict(
      tr('workspaceService.esteWorkspaceEstaEmUso', {
        v:
          routineCount === 1
            ? tr('workspaceDialog.umaRotina')
            : tr('workspaceDialog.rotinas', { routineCount }),
        v2: routineCount === 1 ? tr('workspaceDialog.daRotina') : tr('workspaceDialog.dasRotinas'),
        v3: action === 'edit' ? tr('workspaceService.editaLo') : tr('workspaceService.excluiLo')
      })
    )
}

export function create(data: WorkspaceInput): Promise<WorkspaceSummary> {
  return atomic(async () => {
    const input = normalizeInput(data)
    uniqueName(await model.findAll(), input.name)
    const workspace = await model.create({ ...input, isDefault: false })
    return toSummary(workspace)
  })
}

export function update(id: string, data: Partial<WorkspaceInput>): Promise<WorkspaceSummary> {
  return atomic(async () => {
    const current = requireRecord(await model.findById(id))
    assertCustom(current, 'edit')
    await assertUnused(current, 'edit')
    const input = normalizeInput(data, current)
    uniqueName(await model.findAll(), input.name, current.name)
    const workspace = await model.update(id, input)
    return toSummary(workspace)
  })
}

export function remove(id: string): Promise<WorkspaceDeleteResult> {
  return atomic(async () => {
    const current = requireRecord(await model.findById(id))
    assertCustom(current, 'delete')
    await assertUnused(current, 'delete')
    const deletedTaskCount = await model.countTasks(id)
    await model.remove(id)
    if ((await storedActiveId()) === id) await writeActiveId(defaultWorkspaceId())
    return { deletedTaskCount }
  })
}

export function setActive(id: string): Promise<WorkspaceSelection> {
  return atomic(async () => {
    requireRecord(await model.findById(id))
    await writeActiveId(id)
    return { activeWorkspaceId: id }
  })
}
