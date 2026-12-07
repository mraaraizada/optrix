import { z } from 'zod'
import { HttpError } from './http.ts'

const messageId = z.string().uuid()
const event = z.enum(['sent', 'queued', 'scheduled', 'delivery_delayed', 'delivered', 'opened', 'clicked', 'complained', 'bounced', 'failed', 'suppressed', 'canceled', 'cancelled'])

export type TransportResult = {
  status: 'CAPTURED' | 'ACCEPTED' | 'DELIVERED' | 'FAILED' | 'UNKNOWN'
  messageId?: string
  errorCode?: string | null
  providerEvent?: string
}

export function resendTransport(apiKey: string | undefined, request: typeof fetch) {
  async function api(path: string, options: RequestInit) {
    return request(`https://api.resend.com/emails${path}`, {
      ...options,
      headers: { Authorization: `Bearer ${apiKey}`, ...options.headers },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    })
  }

  return {
    async transmit(from: string, to: string, subject: string, text: string, id: string): Promise<TransportResult> {
      try {
        const response = await api('', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `startupreach/${id}` },
          body: JSON.stringify({ from, to: [to], subject, text }),
        })
        if (response.ok) {
          const data = z.object({ id: messageId }).safeParse(await response.json())
          if (data.success) return { status: 'ACCEPTED', messageId: data.data.id }
        }
        // A timeout, provider exception, or conflicting in-flight request may have reached the provider.
        if ([401, 403].includes(response.status)) return { status: 'FAILED', errorCode: 'RESEND_CONFIGURATION' }
        if ([400, 404, 405, 413, 422, 429].includes(response.status)) {
          return { status: 'FAILED', errorCode: 'RESEND_REJECTED' }
        }
      } catch {
        // The provider response may be lost even when a message was accepted.
      }
      return { status: 'UNKNOWN', errorCode: 'RESEND_UNCONFIRMED' }
    },

    async lookup(id: string): Promise<TransportResult> {
      try {
        const response = await api(`/${messageId.parse(id)}`, { method: 'GET' })
        if (response.ok) {
          const data = z.object({ id: messageId, last_event: z.string().min(1).max(64) }).parse(await response.json())
          if (data.id !== id) throw new Error('Mismatched message')
          const parsed = event.safeParse(data.last_event)
          if (!parsed.success) return { status: 'UNKNOWN', providerEvent: 'unrecognized', errorCode: 'RESEND_EVENT_UNRECOGNIZED' }
          const providerEvent = parsed.data
          if (['delivered', 'opened', 'clicked', 'complained'].includes(providerEvent)) {
            return { status: 'DELIVERED', providerEvent, errorCode: null }
          }
          if (['bounced', 'failed', 'suppressed', 'canceled', 'cancelled'].includes(providerEvent)) {
            return { status: 'FAILED', providerEvent, errorCode: 'RESEND_DELIVERY_FAILED' }
          }
          return { status: 'ACCEPTED', providerEvent, errorCode: null }
        }
      } catch {
        // Preserve the last known status when the lookup itself fails.
      }
      throw new HttpError(503, 'DELIVERY_STATUS_UNAVAILABLE', 'Resend could not confirm the current status. Try again shortly.')
    },
  }
}
