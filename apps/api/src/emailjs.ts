import type { TransportResult } from './resend.ts'

/** EmailJS REST API client — a connected personal mailbox (Gmail/Outlook) sending
 * to any recipient, no custom domain or SMTP credentials needed. Confirmed against
 * the official docs (https://www.emailjs.com/docs/rest-api/send/):
 *
 *   POST https://api.emailjs.com/api/v1.0/email/send
 *   { service_id, template_id, user_id: <public key>, accessToken: <private key>, template_params }
 *
 * Success is a real HTTP 200 with a plain-text "OK" body. The private key
 * (`accessToken`) is what lets this run server-side with no browser origin
 * restriction — it must be set, and the corresponding EmailJS templates must have
 * server-side/private-key-only sending enabled in the EmailJS dashboard, so a
 * request without the private key is rejected rather than silently allowed.
 */
export function emailjsTransport(
  serviceId: string | undefined,
  publicKey: string | undefined,
  privateKey: string | undefined,
  request: typeof fetch,
) {
  return {
    async transmit(templateId: string | undefined, to: string, params: Record<string, string>, _id: string): Promise<TransportResult> {
      if (!serviceId || !publicKey || !privateKey || !templateId) return { status: 'FAILED', errorCode: 'EMAILJS_CONFIGURATION' }
      try {
        const response = await request('https://api.emailjs.com/api/v1.0/email/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            service_id: serviceId,
            template_id: templateId,
            user_id: publicKey,
            accessToken: privateKey,
            template_params: { to_email: to, ...params },
          }),
          signal: AbortSignal.timeout(8000),
          redirect: 'error',
        })
        if (response.ok) return { status: 'ACCEPTED' }
        if (response.status === 422) return { status: 'FAILED', errorCode: 'EMAILJS_REJECTED' }
        if ([401, 403].includes(response.status)) return { status: 'FAILED', errorCode: 'EMAILJS_CONFIGURATION' }
      } catch {
        // A timeout or network failure may still have reached the provider.
      }
      return { status: 'UNKNOWN', errorCode: 'EMAILJS_UNCONFIRMED' }
    },
  }
}
