import { Router } from 'express'
import * as controller from '../controllers/tracker.controller'
import { serialize } from '../controllers/serialize'
export const routes = Router()
routes.get('/', serialize(controller.get))
routes.post('/:id/start', serialize(controller.start))
routes.post('/:id/pause', serialize(controller.pause))
routes.delete('/:id', serialize(controller.reset))
