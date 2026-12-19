// WhatsApp number handling for customers anywhere in the world.
//
// `normalizeCustomerPhone` (customer-mpesa.ts) is Kenyan-only because M-Pesa is, and must stay that way.
// WhatsApp has no such limit, so sharing a quote on WhatsApp uses this instead.
//
// The result is digits only, country code first, no "+": exactly what a WhatsApp address needs
// (`27814582715@s.whatsapp.net`). Pure functions, no database.

export const DEFAULT_CALLING_CODE = '254'

/** E.164: a country code and number of 8 to 15 digits in total, never starting with 0. */
const E164 = /^[1-9]\d{7,14}$/
/** Kenyan mobiles, the one numbering plan this app has always validated tightly. */
const KENYAN_MOBILE = /^254[17]\d{8}$/

/**
 * Turn whatever a person typed into an international number, or null if it cannot be a real one.
 *
 *  - "+27 81 458 2715", "0027 81 458 2715", "27 81 458 2715"  -> "27814582715"
 *  - "0712 345 678", "712345678", "+254 712 345 678"          -> "254712345678"
 *  - "+254 (0) 712 345 678" (trunk zero in brackets)          -> "254712345678"
 *
 * A number written without "+" or "00" and without a leading 0 is read as already having its
 * country code, except the old Kenyan shorthand of nine digits starting 7 or 1.
 * A number with a single leading 0 is a local number, so it takes `defaultCallingCode`.
 */
export function normalizeWhatsAppNumber(input: unknown, defaultCallingCode: string = DEFAULT_CALLING_CODE): string | null {
  const raw = String(input ?? '').replace(/\(0\)/g, '').trim()
  if (!raw || !/^\+?[\d\s().\-]+$/.test(raw)) return null
  const digits = raw.replace(/\D/g, '')
  if (!digits) return null

  let number: string
  if (raw.startsWith('+')) {
    number = digits
  } else if (digits.startsWith('00')) {
    number = digits.slice(2)
  } else if (digits.startsWith('0')) {
    number = `${defaultCallingCode}${digits.slice(1)}`
  } else if (defaultCallingCode === DEFAULT_CALLING_CODE && digits.length === 9 && /^[17]/.test(digits)) {
    number = `${defaultCallingCode}${digits}`
  } else {
    number = digits
  }

  if (!E164.test(number)) return null
  if (number.startsWith(DEFAULT_CALLING_CODE) && !KENYAN_MOBILE.test(number)) return null
  return number
}

/** Shown back to the user, e.g. "+27814582715". Per-country spacing would need a numbering-plan database, so none is guessed. */
export function whatsAppNumberLabel(number: string): string {
  return `+${number}`
}
