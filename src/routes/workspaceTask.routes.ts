import { Router } from 'express'
import * as controller from '../controllers/workspaceTask.controller'
import { serialize } from '../controllers/serialize'

// Rich single-task operations. Collection reads and writes live under /workspaces/:workspaceId/tasks.
export const routes = Router()
routes.get('/:id', serialize(controller.findById))
routes.put('/:id', serialize(controller.update))
routes.patch('/:id/workspace', serialize(controller.move))
routes.patch('/:id/done', serialize(controller.done))
routes.patch('/:id/pending', serialize(controller.pending))

export const collectionRoutes = Router({ mergeParams: true })
collectionRoutes.get('/', serialize(controller.findAll))
collectionRoutes.post('/', serialize(controller.create))
