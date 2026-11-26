import type { Request, Response } from 'express'
import { getHealth } from '../services/health'

export async function health(_request: Request, response: Response): Promise<void> {
  response.json({ data: await getHealth() })
}
