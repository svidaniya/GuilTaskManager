import { serialize } from '../controllers/serialize'
import { Router } from 'express'
import * as controller from '../controllers/taskRoutine.controller'

export const routes = Router()
routes.post('/save', serialize(controller.save))
routes.patch('/:id/paused', serialize(controller.setPaused))
routes.get('/', serialize(controller.findAll))
routes.get('/:id', serialize(controller.findById))
routes.post('/', serialize(controller.create))
routes.put('/:id', serialize(controller.update))
routes.delete('/:id', serialize(controller.remove))
