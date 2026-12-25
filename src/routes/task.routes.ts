import * as workspaceController from '../controllers/workspaceTask.controller'
import { serialize } from '../controllers/serialize'
import { Router } from 'express'
import * as controller from '../controllers/task.controller'
import * as boards from '../controllers/taskBoard.controller'

export const routes = Router()
routes.get('/reminders', serialize(controller.findForReminders))
routes.get('/all', serialize(workspaceController.findEverywhere))
routes.get('/pending', serialize(controller.findPending))
routes.patch('/:id/done', serialize(controller.markAsDone))
routes.patch('/:id/pending', serialize(controller.markAsPending))
routes.get('/boards', serialize(boards.findTaskIds))
routes.get('/:id/board', serialize(boards.find))
routes.put('/:id/board', serialize(boards.save))
routes.get('/:id', serialize(controller.findById))
routes.put('/:id', serialize(controller.update))
routes.delete('/:id', serialize(controller.remove))
