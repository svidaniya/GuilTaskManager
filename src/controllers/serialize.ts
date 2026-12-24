import type { Request, Response, RequestHandler } from 'express'
import { exclusive, requireProfileContext } from '../services/profileSession'
import * as autoBackup from '../services/autoBackup.service'
import { markChanged as markSyncChanged } from '../services/sync.service'

export function serialize(
  handler: (request: Request, response: Response) => Promise<void>,
  needsProfile = true
): RequestHandler {
  return (request, response, next) => {
    void exclusive(async () => {
      if (needsProfile) requireProfileContext(request.get('X-Profile-Id'))
      await handler(request, response)
      // Queued behind this request; unchanged data never produces a new file.
      if (request.method !== 'GET') {
        autoBackup.markChanged()
        markSyncChanged()
        void exclusive(autoBackup.tick)
      }
    }).catch(next)
  }
}
