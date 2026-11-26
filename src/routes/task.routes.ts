import { Router } from 'express'
import * as controller from '../controllers/task.controller'

export const routes = Router()
routes.get('/pending', controller.findPending)
routes.patch('/:id/done', controller.markAsDone)
routes.patch('/:id/pending', controller.markAsPending)
routes.get('/', controller.findAll)
routes.get('/:id', controller.findById)
routes.post('/', controller.create)
routes.put('/:id', controller.update)
routes.delete('/:id', controller.remove)
