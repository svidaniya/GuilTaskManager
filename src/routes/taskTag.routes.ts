import { Router } from 'express'
import * as controller from '../controllers/taskTag.controller'

export const routes = Router()
routes.get('/', controller.findAll)
routes.get('/:taskId/:tagId', controller.findById)
routes.post('/', controller.create)
routes.put('/:taskId/:tagId', controller.update)
routes.delete('/:taskId/:tagId', controller.remove)
