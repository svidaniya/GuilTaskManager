import { Router } from 'express'
import * as controller from '../controllers/profile.controller'
import { serialize } from '../controllers/serialize'

export const routes = Router()
routes.get('/selected', serialize(controller.selected, false))
routes.get('/', serialize(controller.findAll, false))
routes.post('/', serialize(controller.create, false))
routes.post('/leave', serialize(controller.leave, false))
routes.post('/:id/activate', serialize(controller.activate, false))
routes.get('/:id/database-path', serialize(controller.databasePath, false))
routes.delete('/:id/tasks', serialize(controller.deleteAllTasks, false))
routes.put('/:id', serialize(controller.update, false))
routes.delete('/:id', serialize(controller.remove, false))
