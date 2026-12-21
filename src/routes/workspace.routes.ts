import { Router } from 'express'
import * as controller from '../controllers/workspace.controller'
import { serialize } from '../controllers/serialize'

export const routes = Router()
routes.put('/active', serialize(controller.setActive))
routes.get('/', serialize(controller.findAll))
routes.post('/', serialize(controller.create))
routes.put('/:id', serialize(controller.update))
routes.delete('/:id', serialize(controller.remove))
