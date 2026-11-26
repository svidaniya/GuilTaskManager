import type { Request, Response, RequestHandler } from 'express'
import { exclusive, requireProfileContext } from '../services/profileSession'

export function serialize(
  handler: (request: Request, response: Response) => Promise<void>,
  needsProfile = true
): RequestHandler {
  return (request, response, next) => {
    void exclusive(async () => {
      if (needsProfile) requireProfileContext(request.get('X-Profile-Id'))
      await handler(request, response)
    }).catch(next)
  }
}
