import { createContext } from 'react'
import type { WorkspaceSummary } from '../../../../shared/workspace'

/** Os workspaces cujas tarefas aparecem na visão atual vindas de fora. Vazio fora do Geral. */
export const TaskOriginContext = createContext<ReadonlyMap<string, WorkspaceSummary>>(new Map())
