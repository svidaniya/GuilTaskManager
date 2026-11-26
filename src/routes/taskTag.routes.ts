import { serialize } from '../controllers/serialize'
import { Router } from 'express'
import * as controller from '../controllers/taskTag.controller'

export const routes = Router()
routes.get('/', serialize(controller.findAll))
routes.get('/:taskId/:tagId', serialize(controller.findById))
routes.post('/', serialize(controller.create))
routes.put('/:taskId/:tagId', serialize(controller.update))
routes.delete('/:taskId/:tagId', serialize(controller.remove))
