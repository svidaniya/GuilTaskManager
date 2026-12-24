import { routes as trackerRoutes } from './tracker.routes'
import {
  routes as workspaceRoutes,
  collectionRoutes as workspaceTaskRoutes
} from './workspaceTask.routes'
import { routes as workspacesRoutes } from './workspace.routes'
import { routes as profileRoutes } from './profile.routes'
import { routes as profileSyncRoutes } from './profileSync.routes'
import { routes as syncRoutes } from './sync.routes'
import { routes as backupRoutes } from './backup.routes'
import { serialize } from '../controllers/serialize'
import { Router } from 'express'
import { health } from '../controllers/health'

import { routes as appSettingRoutes } from './appSetting.routes'
import { routes as taskStatusRoutes } from './taskStatus.routes'
import { routes as taskRoutes } from './task.routes'
import { routes as tagRoutes } from './tag.routes'
import { routes as taskTagRoutes } from './taskTag.routes'
import { routes as timeEntryRoutes } from './timeEntry.routes'
import { routes as timeAdjustmentRoutes } from './timeAdjustment.routes'
import { routes as taskTemplateRoutes } from './taskTemplate.routes'
import { routes as taskRoutineRoutes } from './taskRoutine.routes'
import { routes as routineExecutionRoutes } from './routineExecution.routes'
export const routes = Router()
routes.get('/health', serialize(health, false))

routes.use('/settings', appSettingRoutes)
routes.use('/task-statuses', taskStatusRoutes)
routes.use('/tasks', taskRoutes)
routes.use('/tags', tagRoutes)
routes.use('/task-tags', taskTagRoutes)
routes.use('/time-entries', timeEntryRoutes)
routes.use('/time-adjustments', timeAdjustmentRoutes)
routes.use('/task-templates', taskTemplateRoutes)
routes.use('/task-routines', taskRoutineRoutes)
routes.use('/routine-executions', routineExecutionRoutes)
routes.use('/workspaces/:workspaceId/tasks', workspaceTaskRoutes)
routes.use('/workspaces', workspacesRoutes)

routes.use('/profiles', profileRoutes)
routes.use('/profile', profileSyncRoutes)
routes.use('/sync', syncRoutes)
routes.use('/backup', backupRoutes)

routes.use('/tracker', trackerRoutes)
routes.use('/workspace/tasks', workspaceRoutes)
