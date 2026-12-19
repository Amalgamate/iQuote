/**
 * How a receipt email's delivery status is shown to the user.
 *
 * Statuses come from the API and from the email provider's webhooks: PENDING while a send is in progress,
 * SENT once the provider accepted it, then DELIVERED, BOUNCED or SUPPRESSED as the provider reports back.
 * Anything not recognised is treated as a failure so a problem is never shown as "Sending".
 */
export type ReceiptDeliveryTone = 'ok' | 'bad' | 'wait'

export function receiptDeliveryLabel(status: string): { text: string; tone: ReceiptDeliveryTone } {
  switch (status.toUpperCase()) {
    case 'SENT': return { text: '✓ Receipt sent', tone: 'ok' }
    case 'DELIVERED': return { text: '✓ Receipt delivered', tone: 'ok' }
    case 'PENDING': return { text: '… Sending', tone: 'wait' }
    case 'BOUNCED': return { text: '✗ Email bounced', tone: 'bad' }
    case 'SUPPRESSED': return { text: '✗ Not sent, address blocked', tone: 'bad' }
    default: return { text: '✗ Send failed', tone: 'bad' }
  }
}
