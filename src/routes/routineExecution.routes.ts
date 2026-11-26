import { Router } from 'express'
import * as controller from '../controllers/routineExecution.controller'

export const routes = Router()
routes.get('/', controller.findAll)
routes.get('/:itemId/:occurrenceAt', controller.findById)
routes.post('/', controller.create)
routes.put('/:itemId/:occurrenceAt', controller.update)
routes.delete('/:itemId/:occurrenceAt', controller.remove)
