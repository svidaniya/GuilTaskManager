import { Router } from 'express'
import * as controller from '../controllers/sync.controller'
import { serialize } from '../controllers/serialize'

export const routes = Router()
routes.get('/status', serialize(controller.status))
routes.post('/test-api', serialize(controller.testApi))
routes.get('/token', serialize(controller.revealToken))
routes.post('/token', serialize(controller.createToken))
routes.put('/token', serialize(controller.attachToken))
routes.delete('/token', serialize(controller.detachToken))
routes.delete('/token/remote', serialize(controller.deleteRemoteToken))
routes.post('/commit', serialize(controller.commit))
routes.post('/pull/preview', serialize(controller.previewPull))
routes.post('/pull', serialize(controller.pull))
