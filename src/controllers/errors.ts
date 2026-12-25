import type { ErrorRequestHandler } from 'express'
import { ApiError } from '../shared/apiError'
import { tr } from '../shared/i18n'

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express requires four parameters for error middleware.
export const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof ApiError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } })
    return
  }
  const known: Record<string, [number, string, string]> = {
    P2002: [409, 'CONFLICT', tr('errors.registroDuplicado')],
    P2003: [409, 'REFERENCE_CONFLICT', tr('errors.registroReferenciadoNaoExisteOu')],
    P2025: [404, 'NOT_FOUND', tr('errors.registroNaoEncontrado')],
    P2028: [409, 'TRANSACTION_CONFLICT', tr('errors.naoFoiPossivelConcluirA')],
    P2034: [409, 'TRANSACTION_CONFLICT', tr('errors.naoFoiPossivelConcluirA')]
  }
  const [status, code, message] =
    known[String(error?.code)] ??
    (error?.status === 400
      ? [400, 'BAD_REQUEST', tr('errors.requisicaoOuJsonInvalido')]
      : error?.status === 413
        ? [413, 'PAYLOAD_TOO_LARGE', tr('errors.corpoDaRequisicaoMuitoGrande')]
        : [500, 'INTERNAL_ERROR', tr('errors.naoFoiPossivelAtenderA')])
  if (status === 500) console.error('Erro na API local:', error)
  response.status(status).json({ error: { code, message } })
}
