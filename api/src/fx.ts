// Foreign-currency conversion for quotes. Pure functions, no database, no network.
//
// Convention: a rate is "base units per 1 target unit", the way people read it aloud:
// "1 ZAR = 7.12 KES" is rate 7.12 with base KES and target ZAR. A target price is
//   source / rate * (1 + margin / 100)
// so a positive margin always raises what the customer pays, never lowers it.
//
// Conversion always starts from the base-currency price, never from an already converted
// one, so switching target currency or changing the rate never compounds rounding.

export const MAX_RATE = 1e9
export const MAX_MARGIN_PERCENT = 50
/** A saved rate older than this is flagged stale; it is still usable, but the UI says so. */
export const STALE_AFTER_DAYS = 3

export function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits
  const sign = value < 0 ? -1 : 1
  return (sign * Math.round(Math.abs(value) * factor + 1e-9)) / factor
}

export function validateRate(rate: unknown): { ok: true; value: number } | { ok: false; message: string } {
  const value = typeof rate === 'string' ? Number(rate) : rate
  if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false, message: 'Exchange rate must be a number.' }
  if (value <= 0) return { ok: false, message: 'Exchange rate must be greater than zero.' }
  if (value > MAX_RATE) return { ok: false, message: 'Exchange rate is out of range.' }
  return { ok: true, value }
}

export function validateMargin(margin: unknown): { ok: true; value: number } | { ok: false; message: string } {
  if (margin === undefined || margin === null || margin === '') return { ok: true, value: 0 }
  const value = typeof margin === 'string' ? Number(margin) : margin
  if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false, message: 'Margin must be a number.' }
  if (value < 0 || value > MAX_MARGIN_PERCENT) return { ok: false, message: `Margin must be between 0 and ${MAX_MARGIN_PERCENT}%.` }
  return { ok: true, value }
}

/** Base price -> target price, rounded to the target currency's minor units. */
export function convertAmount(source: number, rate: number, marginPercent: number, digits: number): number {
  return roundTo((source / rate) * (1 + marginPercent / 100), digits)
}

export type PriorConversion = { rate: number; marginPercent: number } | null

export type FxLineInput = {
  id: string
  quantity: number
  unitPrice: number
  /** The base-currency price this line was converted from. Null if never converted, or if the line was edited since. */
  fxSourceUnitPrice: number | null
  taxRate: number | null
}

export type FxLineResult = {
  id: string
  unitPrice: number
  /** Base-currency price kept for later re-conversion; null when reverting to the base currency. */
  fxSourceUnitPrice: number | null
  amount: number
  tax: number
  /** True when the base price had to be recovered by reversing the previous conversion. */
  recovered: boolean
}

export type FxQuoteResult = {
  lines: FxLineResult[]
  subtotal: number
  taxTotal: number
  total: number
}

/**
 * Work out the base-currency price of a line. Prefer the stored source. If the quote was converted
 * and the line was edited afterwards (source lost), reverse the previous conversion instead.
 */
export function sourcePrice(line: FxLineInput, prior: PriorConversion, baseDigits: number): { value: number; recovered: boolean } {
  if (line.fxSourceUnitPrice != null) return { value: line.fxSourceUnitPrice, recovered: false }
  if (!prior) return { value: line.unitPrice, recovered: false }
  return { value: roundTo((line.unitPrice * prior.rate) / (1 + prior.marginPercent / 100), baseDigits), recovered: true }
}

/**
 * Convert every line of a quote.
 *  - rate = null reverts to the base currency (prices return to their source values).
 *  - Each line amount is rounded to the currency's minor units, tax is rounded per line, and the
 *    totals are sums of those rounded figures, so the printed lines always add up to the printed total.
 */
export function convertQuote(
  lines: FxLineInput[],
  options: { rate: number | null; marginPercent: number; targetDigits: number; baseDigits: number; prior: PriorConversion },
): FxQuoteResult {
  const { rate, marginPercent, targetDigits, baseDigits, prior } = options
  let subtotal = 0
  let taxTotal = 0
  const results = lines.map((line): FxLineResult => {
    const source = sourcePrice(line, prior, baseDigits)
    const unitPrice = rate == null ? roundTo(source.value, baseDigits) : convertAmount(source.value, rate, marginPercent, targetDigits)
    const digits = rate == null ? baseDigits : targetDigits
    const amount = roundTo(line.quantity * unitPrice, digits)
    const tax = line.taxRate == null ? 0 : roundTo((amount * line.taxRate) / 100, digits)
    subtotal += amount
    taxTotal += tax
    return { id: line.id, unitPrice, fxSourceUnitPrice: rate == null ? null : source.value, amount, tax, recovered: source.recovered }
  })
  const digits = rate == null ? baseDigits : targetDigits
  const roundedSubtotal = roundTo(subtotal, digits)
  const roundedTax = roundTo(taxTotal, digits)
  return { lines: results, subtotal: roundedSubtotal, taxTotal: roundedTax, total: roundTo(roundedSubtotal + roundedTax, digits) }
}

export function rateAgeDays(asOf: Date, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - asOf.getTime()) / 86_400_000))
}

export function isStaleRate(asOf: Date, now: Date = new Date()): boolean {
  return rateAgeDays(asOf, now) > STALE_AFTER_DAYS
}

/** "1 ZAR = 7.12 KES, 18 Dec 2026" — the line printed on a converted quote so the figure can be reproduced. */
export function describeRate(base: string, target: string, rate: number, asOf: Date): string {
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(asOf)
  const shown = rate >= 100 ? rate.toFixed(2) : rate.toPrecision(5).replace(/\.?0+$/, '')
  return `1 ${target} = ${shown} ${base}, ${date}`
}
