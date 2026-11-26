import { Router } from 'express'
import * as controller from '../controllers/profileSync.controller'
import { serialize } from '../controllers/serialize'

export const routes = Router()
routes.get('/export', serialize(controller.exportProfile))
routes.post('/import', serialize(controller.importProfile))
