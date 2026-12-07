import type { NextFunction, Request, Response } from 'express'
import { z } from 'zod'

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
  }
}

export const missing = () => new HttpError(404, 'NOT_FOUND', 'The requested resource could not be found.')
export const conflict = (message: string) => new HttpError(409, 'CONFLICT', message)
export const forbidden = (message: string) => new HttpError(403, 'FORBIDDEN', message)
export const unauthorized = () => new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue.')
export const unavailable = (message: string) => new HttpError(503, 'UNAVAILABLE', message)
export const routeId = z.uuid()
export const expectedRevision = z.number().int().min(1)
export const blankBody = z.object({}).strict()

export function send(res: Response, data: unknown, status = 200) {
  res.status(status).json({ data })
}

export function errorHandler(error: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    next(error)
    return
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } })
    return
  }
  if (error instanceof z.ZodError) {
    const issue = error.issues[0]
    const field = issue?.path.join('.')
    const message = issue?.code === 'unrecognized_keys' ? 'Unexpected input fields.' : field ? `Check ${field}: ${issue.message}` : issue?.message
    res.status(400).json({ error: { code: 'VALIDATION', message: message || 'Check the request fields.' } })
    return
  }
  const known = error && typeof error === 'object' ? error as { status?: number; code?: string; name?: string } : {}
  if (known.code === 'P2002') {
    res.status(409).json({ error: { code: 'CONFLICT', message: 'This operation is already recorded.' } })
    return
  }
  const status = known.status === 413 ? 413 : known.status === 400 ? 400 : 500
  if (status === 500) {
    const detail = error instanceof Error ? error.message : String(error)
    console.error(JSON.stringify({ event: 'request_error', requestId: res.locals.requestId, method: req.method, path: req.path, category: known.code || known.name || 'unknown', detail }))
  }
  res.status(status).json({ error: {
    code: status === 500 ? 'INTERNAL' : 'VALIDATION',
    message: status === 413 ? 'The request exceeds the size limit.' : status === 400 ? 'The request could not be read.' : 'Something went wrong. Try again shortly.',
  } })
}
