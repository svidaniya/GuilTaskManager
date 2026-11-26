import { serialize } from '../controllers/serialize'
import { Router } from 'express'
import * as controller from '../controllers/routineExecution.controller'

export const routes = Router()
routes.get('/', serialize(controller.findAll))
routes.get('/:itemId/:occurrenceAt', serialize(controller.findById))
routes.post('/', serialize(controller.create))
routes.put('/:itemId/:occurrenceAt', serialize(controller.update))
routes.delete('/:itemId/:occurrenceAt', serialize(controller.remove))
