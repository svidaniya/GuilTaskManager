import { serialize } from '../controllers/serialize'
import { Router } from 'express'
import * as controller from '../controllers/taskStatus.controller'

export const routes = Router()
routes.post('/reset', serialize(controller.reset))
routes.get('/', serialize(controller.findAll))
routes.get('/:id', serialize(controller.findById))
routes.post('/', serialize(controller.create))
routes.put('/:id', serialize(controller.update))
routes.delete('/:id', serialize(controller.remove))
