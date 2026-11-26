import { Router } from 'express'
import * as controller from '../controllers/workspaceTask.controller'
import { serialize } from '../controllers/serialize'
export const routes = Router()
routes.get('/', serialize(controller.findAll))
routes.get('/:id', serialize(controller.findById))
routes.post('/', serialize(controller.create))
routes.put('/:id', serialize(controller.update))
routes.patch('/:id/done', serialize(controller.done))
routes.patch('/:id/pending', serialize(controller.pending))
