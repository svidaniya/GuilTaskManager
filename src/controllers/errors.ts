import type { ErrorRequestHandler } from 'express'
import { ApiError } from '../shared/apiError'

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express requires four parameters for error middleware.
export const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof ApiError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } })
    return
  }
  const known: Record<string, [number, string, string]> = {
    P2002: [409, 'CONFLICT', 'Registro duplicado.'],
    P2003: [409, 'REFERENCE_CONFLICT', 'Registro referenciado não existe ou ainda está em uso.'],
    P2025: [404, 'NOT_FOUND', 'Registro não encontrado.'],
    P2028: [409, 'TRANSACTION_CONFLICT', 'Não foi possível concluir a alteração; tente novamente.'],
    P2034: [409, 'TRANSACTION_CONFLICT', 'Não foi possível concluir a alteração; tente novamente.']
  }
  const [status, code, message] =
    known[String(error?.code)] ??
    (error?.status === 400
      ? [400, 'BAD_REQUEST', 'Requisição ou JSON inválido.']
      : error?.status === 413
        ? [413, 'PAYLOAD_TOO_LARGE', 'Corpo da requisição muito grande.']
        : [500, 'INTERNAL_ERROR', 'Não foi possível atender à solicitação.'])
  if (status === 500) console.error('Erro na API local:', error)
  response.status(status).json({ error: { code, message } })
}
