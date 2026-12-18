// Currency registry for multi-currency quotes.
//
// Built on the platform's ISO 4217 data (Intl) rather than a hand-kept list, so every
// currency a customer might be quoted in is available. Pure functions, no database.

export type CurrencyInfo = {
  code: string
  name: string
  symbol: string
  /** Minor-unit digits: 2 for KES/ZAR/USD, 0 for JPY/UGX/RWF, 3 for KWD. */
  digits: number
}

/** Used only when the runtime has no Intl.supportedValuesOf (very old Node). */
const FALLBACK_CODES = [
  'KES', 'USD', 'EUR', 'GBP', 'ZAR', 'UGX', 'TZS', 'RWF', 'NGN', 'GHS', 'ETB', 'EGP', 'MAD', 'XOF', 'XAF',
  'ZMW', 'MWK', 'MZN', 'BWP', 'NAD', 'AED', 'SAR', 'INR', 'CNY', 'JPY', 'CAD', 'AUD', 'CHF',
]

/**
 * Default currency for a country, keyed by the country name as stored on Organisation.country
 * and (later) Customer.country. African markets plus the main trading partners.
 */
export const COUNTRY_CURRENCY: Record<string, string> = {
  Algeria: 'DZD', Angola: 'AOA', Benin: 'XOF', Botswana: 'BWP', 'Burkina Faso': 'XOF', Burundi: 'BIF',
  'Cabo Verde': 'CVE', Cameroon: 'XAF', 'Central African Republic': 'XAF', Chad: 'XAF', Comoros: 'KMF',
  'Democratic Republic of the Congo': 'CDF', 'DR Congo': 'CDF', 'Republic of the Congo': 'XAF',
  "Côte d'Ivoire": 'XOF', 'Ivory Coast': 'XOF', Djibouti: 'DJF', Egypt: 'EGP', 'Equatorial Guinea': 'XAF',
  Eritrea: 'ERN', Eswatini: 'SZL', Ethiopia: 'ETB', Gabon: 'XAF', Gambia: 'GMD', Ghana: 'GHS', Guinea: 'GNF',
  'Guinea-Bissau': 'XOF', Kenya: 'KES', Lesotho: 'LSL', Liberia: 'LRD', Libya: 'LYD', Madagascar: 'MGA',
  Malawi: 'MWK', Mali: 'XOF', Mauritania: 'MRU', Mauritius: 'MUR', Morocco: 'MAD', Mozambique: 'MZN',
  Namibia: 'NAD', Niger: 'XOF', Nigeria: 'NGN', Rwanda: 'RWF', Senegal: 'XOF', Seychelles: 'SCR',
  'Sierra Leone': 'SLE', Somalia: 'SOS', 'South Africa': 'ZAR', 'South Sudan': 'SSP', Sudan: 'SDG',
  Tanzania: 'TZS', Togo: 'XOF', Tunisia: 'TND', Uganda: 'UGX', Zambia: 'ZMW', Zimbabwe: 'ZWG',
  'United Arab Emirates': 'AED', 'Saudi Arabia': 'SAR', India: 'INR', China: 'CNY', Japan: 'JPY',
  'United Kingdom': 'GBP', 'United States': 'USD', Canada: 'CAD', Australia: 'AUD', Switzerland: 'CHF',
  Germany: 'EUR', France: 'EUR', Italy: 'EUR', Spain: 'EUR', Netherlands: 'EUR', Ireland: 'EUR', Belgium: 'EUR',
}

const CODE = /^[A-Z]{3}$/

export function normalizeCurrencyCode(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim().toUpperCase()
  return CODE.test(code) ? code : null
}

function supportedCodes(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
  try {
    const codes = intl.supportedValuesOf?.('currency')
    if (codes?.length) return codes
  } catch {
    // fall through to the static list
  }
  return FALLBACK_CODES
}

let codeSet: Set<string> | null = null

/** True when the code is a real ISO 4217 currency the runtime can format. */
export function isKnownCurrency(value: unknown): boolean {
  const code = normalizeCurrencyCode(value)
  if (!code) return false
  codeSet ??= new Set(supportedCodes())
  return codeSet.has(code)
}

export function currencyDigits(code: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

export function currencyInfo(code: string): CurrencyInfo {
  let name = code
  let symbol = code
  try {
    name = new Intl.DisplayNames(['en'], { type: 'currency' }).of(code) ?? code
  } catch {
    // keep the code as the name
  }
  try {
    const parts = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).formatToParts(1)
    symbol = parts.find((part) => part.type === 'currency')?.value ?? code
  } catch {
    // keep the code as the symbol
  }
  return { code, name, symbol, digits: currencyDigits(code) }
}

/** Every currency, A to Z by code, for the quote currency picker. */
export function listCurrencies(): CurrencyInfo[] {
  return [...new Set(supportedCodes())].sort().map(currencyInfo)
}

/**
 * The tax-identification label a business in this country prints next to its tax number.
 * Kenya's is the KRA PIN; other countries get a neutral, accurate label rather than a Kenyan one
 * (or nothing at all when the country is unknown).
 */
export function taxLabelForCountry(country: string | null | undefined): string {
  const value = (country ?? '').trim().toLowerCase()
  if (!value) return 'Tax PIN'
  if (value === 'kenya' || value === 'ke' || value === 'ken') return 'KRA PIN'
  if (value === 'tanzania' || value === 'tz' || value === 'tza') return 'TIN'
  if (value === 'uganda' || value === 'ug' || value === 'uga') return 'TIN'
  if (value === 'rwanda' || value === 'rw' || value === 'rwa') return 'TIN'
  if (value === 'nigeria' || value === 'ng' || value === 'nga') return 'TIN'
  if (value === 'ghana' || value === 'gh' || value === 'gha') return 'TIN'
  if (value === 'south africa' || value === 'za' || value === 'zaf') return 'VAT No'
  if (value === 'zambia' || value === 'zm' || value === 'zmb') return 'TPIN'
  if (value === 'zimbabwe' || value === 'zw' || value === 'zwe') return 'BP No'
  return 'Tax PIN'
}

/** The currency a customer from this country would normally be quoted in, or null if unknown. */
export function currencyForCountry(country: string | null | undefined): string | null {
  if (!country) return null
  const wanted = country.trim().toLowerCase()
  for (const [name, code] of Object.entries(COUNTRY_CURRENCY)) {
    if (name.toLowerCase() === wanted) return code
  }
  return null
}
