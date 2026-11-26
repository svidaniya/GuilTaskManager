import { Router } from 'express'
import * as controller from '../controllers/timeAdjustment.controller'

export const routes = Router()
routes.get('/', controller.findAll)
routes.get('/:id', controller.findById)
routes.post('/', controller.create)
routes.put('/:id', controller.update)
routes.delete('/:id', controller.remove)
