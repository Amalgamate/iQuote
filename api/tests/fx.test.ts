import { describe, expect, it } from 'vitest'
import {
  convertAmount,
  convertQuote,
  describeRate,
  isStaleRate,
  rateAgeDays,
  roundTo,
  sourcePrice,
  validateMargin,
  validateRate,
} from '../src/fx'
import {
  COUNTRY_CURRENCY,
  currencyDigits,
  currencyForCountry,
  currencyInfo,
  isKnownCurrency,
  listCurrencies,
  normalizeCurrencyCode,
} from '../src/currencies'

describe('currency registry', () => {
  it('accepts every real currency, not just a short list', () => {
    for (const code of ['KES', 'ZAR', 'USD', 'EUR', 'GBP', 'NGN', 'GHS', 'XOF', 'AED', 'JPY', 'ZMW']) {
      expect(isKnownCurrency(code)).toBe(true)
    }
  })

  it('rejects junk', () => {
    expect(isKnownCurrency('ZZZ')).toBe(false)
    expect(isKnownCurrency('RAND')).toBe(false)
    expect(isKnownCurrency('')).toBe(false)
    expect(isKnownCurrency(42)).toBe(false)
    expect(isKnownCurrency(null)).toBe(false)
  })

  it('normalises case and whitespace', () => {
    expect(normalizeCurrencyCode(' zar ')).toBe('ZAR')
    expect(normalizeCurrencyCode('zr')).toBeNull()
  })

  it('knows minor-unit digits', () => {
    expect(currencyDigits('KES')).toBe(2)
    expect(currencyDigits('ZAR')).toBe(2)
    expect(currencyDigits('UGX')).toBe(0)
    expect(currencyDigits('JPY')).toBe(0)
    expect(currencyDigits('KWD')).toBe(3)
  })

  it('describes a currency', () => {
    const zar = currencyInfo('ZAR')
    expect(zar.code).toBe('ZAR')
    expect(zar.name.toLowerCase()).toContain('rand')
    expect(zar.digits).toBe(2)
  })

  it('lists many currencies, sorted, including ZAR and KES', () => {
    const all = listCurrencies()
    expect(all.length).toBeGreaterThan(100)
    const codes = all.map((c) => c.code)
    expect(codes).toContain('ZAR')
    expect(codes).toContain('KES')
    expect([...codes].sort()).toEqual(codes)
  })

  it('maps countries to currencies case-insensitively', () => {
    expect(currencyForCountry('South Africa')).toBe('ZAR')
    expect(currencyForCountry('  south africa ')).toBe('ZAR')
    expect(currencyForCountry('Kenya')).toBe('KES')
    expect(currencyForCountry('Atlantis')).toBeNull()
    expect(currencyForCountry(null)).toBeNull()
  })

  it('only maps countries to known currencies', () => {
    for (const [country, code] of Object.entries(COUNTRY_CURRENCY)) {
      expect(isKnownCurrency(code), `${country} -> ${code}`).toBe(true)
    }
  })
})

describe('rate and margin validation', () => {
  it('accepts a normal rate, including numeric strings', () => {
    expect(validateRate(7.12)).toEqual({ ok: true, value: 7.12 })
    expect(validateRate('7.12')).toEqual({ ok: true, value: 7.12 })
  })

  it('rejects zero, negative, NaN, infinite and absurd rates', () => {
    for (const bad of [0, -1, NaN, Infinity, 'abc', null, undefined, 1e12]) {
      expect(validateRate(bad).ok).toBe(false)
    }
  })

  it('defaults margin to zero and bounds it', () => {
    expect(validateMargin(undefined)).toEqual({ ok: true, value: 0 })
    expect(validateMargin('')).toEqual({ ok: true, value: 0 })
    expect(validateMargin(3)).toEqual({ ok: true, value: 3 })
    expect(validateMargin(-1).ok).toBe(false)
    expect(validateMargin(51).ok).toBe(false)
    expect(validateMargin('x').ok).toBe(false)
  })
})

describe('roundTo', () => {
  it('rounds half up to the currency minor unit', () => {
    expect(roundTo(1.005, 2)).toBe(1.01)
    expect(roundTo(2.675, 2)).toBe(2.68)
    expect(roundTo(140.845, 2)).toBe(140.85)
    expect(roundTo(1234.5, 0)).toBe(1235)
    expect(roundTo(1.0005, 3)).toBe(1.001)
  })
})

describe('convertAmount', () => {
  it('divides by "base per target" so KES prices become fewer ZAR', () => {
    expect(convertAmount(7120, 7.12, 0, 2)).toBe(1000)
  })

  it('a positive margin raises the customer price', () => {
    expect(convertAmount(7120, 7.12, 5, 2)).toBe(1050)
    expect(convertAmount(7120, 7.12, 5, 2)).toBeGreaterThan(convertAmount(7120, 7.12, 0, 2))
  })

  it('rounds to zero-decimal currencies', () => {
    expect(convertAmount(1000, 0.03, 0, 0)).toBe(33333)
  })
})

const lines = [
  { id: 'a', quantity: 2, unitPrice: 7120, fxSourceUnitPrice: null, taxRate: 16 },
  { id: 'b', quantity: 3, unitPrice: 3560, fxSourceUnitPrice: null, taxRate: null },
]

describe('convertQuote', () => {
  const base = { marginPercent: 0, targetDigits: 2, baseDigits: 2, prior: null }

  it('converts every line and keeps the base price for re-conversion', () => {
    const result = convertQuote(lines, { ...base, rate: 7.12 })
    expect(result.lines[0]).toMatchObject({ id: 'a', unitPrice: 1000, fxSourceUnitPrice: 7120, amount: 2000, tax: 320 })
    expect(result.lines[1]).toMatchObject({ id: 'b', unitPrice: 500, fxSourceUnitPrice: 3560, amount: 1500, tax: 0 })
    expect(result.subtotal).toBe(3500)
    expect(result.taxTotal).toBe(320)
    expect(result.total).toBe(3820)
  })

  it('printed lines always add up to the printed total', () => {
    const awkward = [
      { id: 'x', quantity: 3, unitPrice: 1000, fxSourceUnitPrice: null, taxRate: 15 },
      { id: 'y', quantity: 7, unitPrice: 333, fxSourceUnitPrice: null, taxRate: 15 },
      { id: 'z', quantity: 1, unitPrice: 99, fxSourceUnitPrice: null, taxRate: null },
    ]
    const result = convertQuote(awkward, { ...base, rate: 7.31 })
    const sumLines = result.lines.reduce((total, line) => total + line.amount, 0)
    const sumTax = result.lines.reduce((total, line) => total + line.tax, 0)
    expect(result.subtotal).toBeCloseTo(sumLines, 2)
    expect(result.taxTotal).toBeCloseTo(sumTax, 2)
    expect(result.total).toBeCloseTo(result.subtotal + result.taxTotal, 2)
  })

  it('converting twice from the same source never compounds', () => {
    const first = convertQuote(lines, { ...base, rate: 7.12 })
    const asStored = lines.map((line, i) => ({ ...line, unitPrice: first.lines[i].unitPrice, fxSourceUnitPrice: first.lines[i].fxSourceUnitPrice }))
    const second = convertQuote(asStored, { ...base, rate: 7.5, prior: { rate: 7.12, marginPercent: 0 } })
    const direct = convertQuote(lines, { ...base, rate: 7.5 })
    expect(second.lines.map((l) => l.unitPrice)).toEqual(direct.lines.map((l) => l.unitPrice))
    expect(second.total).toBe(direct.total)
  })

  it('reverting to the base currency restores the original prices exactly', () => {
    const converted = convertQuote(lines, { ...base, rate: 7.12, marginPercent: 4 })
    const asStored = lines.map((line, i) => ({ ...line, unitPrice: converted.lines[i].unitPrice, fxSourceUnitPrice: converted.lines[i].fxSourceUnitPrice }))
    const reverted = convertQuote(asStored, { ...base, rate: null, prior: { rate: 7.12, marginPercent: 4 } })
    expect(reverted.lines.map((l) => l.unitPrice)).toEqual([7120, 3560])
    expect(reverted.lines.every((l) => l.fxSourceUnitPrice === null)).toBe(true)
    expect(reverted.subtotal).toBe(7120 * 2 + 3560 * 3)
  })

  it('recovers the base price when a converted line was edited and lost its source', () => {
    const edited = { id: 'a', quantity: 1, unitPrice: 1050, fxSourceUnitPrice: null, taxRate: null }
    const result = convertQuote([edited], { ...base, rate: 7.12, marginPercent: 0, prior: { rate: 7.12, marginPercent: 5 } })
    expect(result.lines[0].recovered).toBe(true)
    expect(result.lines[0].fxSourceUnitPrice).toBe(7120)
    expect(result.lines[0].unitPrice).toBe(1000)
  })

  it('handles zero-decimal target currencies', () => {
    const result = convertQuote(
      [{ id: 'a', quantity: 2, unitPrice: 1000, fxSourceUnitPrice: null, taxRate: null }],
      { ...base, rate: 0.035, targetDigits: 0 },
    )
    expect(Number.isInteger(result.lines[0].unitPrice)).toBe(true)
    expect(Number.isInteger(result.total)).toBe(true)
  })

  it('handles an empty quote', () => {
    expect(convertQuote([], { ...base, rate: 7.12 })).toEqual({ lines: [], subtotal: 0, taxTotal: 0, total: 0 })
  })
})

describe('sourcePrice', () => {
  it('prefers the stored source over any arithmetic', () => {
    expect(sourcePrice({ id: 'a', quantity: 1, unitPrice: 1000, fxSourceUnitPrice: 7120, taxRate: null }, { rate: 7.12, marginPercent: 9 }, 2))
      .toEqual({ value: 7120, recovered: false })
  })

  it('treats an unconverted quote line price as the base price', () => {
    expect(sourcePrice({ id: 'a', quantity: 1, unitPrice: 500, fxSourceUnitPrice: null, taxRate: null }, null, 2))
      .toEqual({ value: 500, recovered: false })
  })
})

describe('rate age and description', () => {
  const day = 86_400_000
  const now = new Date('2026-12-18T12:00:00Z')

  it('counts whole days and flags rates older than three days', () => {
    expect(rateAgeDays(new Date(now.getTime() - day * 2), now)).toBe(2)
    expect(isStaleRate(new Date(now.getTime() - day * 3), now)).toBe(false)
    expect(isStaleRate(new Date(now.getTime() - day * 4), now)).toBe(true)
  })

  it('never reports a negative age for a future-dated rate', () => {
    expect(rateAgeDays(new Date(now.getTime() + day), now)).toBe(0)
  })

  it('prints the rate and its date so the figure can be reproduced', () => {
    expect(describeRate('KES', 'ZAR', 7.12, new Date('2026-12-18T09:00:00Z'))).toBe('1 ZAR = 7.12 KES, 18 Dec 2026')
    expect(describeRate('KES', 'USD', 129.4, new Date('2026-12-05T00:00:00Z'))).toBe('1 USD = 129.40 KES, 5 Dec 2026')
  })
})
