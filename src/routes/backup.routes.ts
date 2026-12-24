import { Router } from 'express'
import * as controller from '../controllers/backup.controller'
import { serialize } from '../controllers/serialize'

export const routes = Router()
routes.get('/status', serialize(controller.status))
routes.post('/run', serialize(controller.run))
routes.get('/history', serialize(controller.history))
routes.get('/history/:id/diff', serialize(controller.diff))
routes.post('/history/:id/restore', serialize(controller.restore))
routes.delete('/history', serialize(controller.removeAll))
routes.delete('/history/:id', serialize(controller.remove))
