import { describe, expect, it } from 'vitest'
import { normalizeWhatsAppNumber, whatsAppNumberLabel } from '../src/phone'
import { normalizeCustomerPhone } from '../src/customer-mpesa'

describe('normalizeWhatsAppNumber', () => {
  it('accepts the South African number from the bug report, however it is typed', () => {
    for (const typed of ['+27 81 458 2715', '+27814582715', '0027 81 458 2715', '27 81 458 2715', '+27 (81) 458-2715', '  +27.81.458.2715 ']) {
      expect(normalizeWhatsAppNumber(typed), typed).toBe('27814582715')
    }
  })

  it('accepts numbers from around the world', () => {
    expect(normalizeWhatsAppNumber('+1 (415) 555-2671')).toBe('14155552671')
    expect(normalizeWhatsAppNumber('+44 7911 123456')).toBe('447911123456')
    expect(normalizeWhatsAppNumber('+971 50 123 4567')).toBe('971501234567')
    expect(normalizeWhatsAppNumber('+234 802 123 4567')).toBe('2348021234567')
    expect(normalizeWhatsAppNumber('+91 98765 43210')).toBe('919876543210')
    expect(normalizeWhatsAppNumber('+86 138 0013 8000')).toBe('8613800138000')
    expect(normalizeWhatsAppNumber('+55 11 91234-5678')).toBe('5511912345678')
    expect(normalizeWhatsAppNumber('+255 712 345 678')).toBe('255712345678')
  })

  it('still reads every Kenyan format that worked before', () => {
    for (const typed of ['0712345678', '0712 345 678', '712345678', '254712345678', '+254 712 345 678', '0100123456', '100123456']) {
      expect(normalizeWhatsAppNumber(typed), typed).toBe(normalizeCustomerPhone(typed))
    }
    // Newly readable: the trunk zero written in brackets after the country code.
    expect(normalizeWhatsAppNumber('+254 (0) 712 345 678')).toBe('254712345678')
    expect(normalizeWhatsAppNumber('0712345678')).toBe('254712345678')
    expect(normalizeWhatsAppNumber('0112345678')).toBe('254112345678')
  })

  it('is no more lenient than before for Kenyan numbers', () => {
    expect(normalizeWhatsAppNumber('0223456789')).toBeNull()
    expect(normalizeWhatsAppNumber('+254 20 123 4567')).toBeNull()
    expect(normalizeWhatsAppNumber('+254712')).toBeNull()
  })

  it('rejects things that cannot be a phone number', () => {
    for (const bad of ['', '   ', 'abc', 'call me', '12345', '+27', '+0 712345678', '+27814582715123456', '+27 81 458 2715 ext 4', null, undefined, 42]) {
      expect(normalizeWhatsAppNumber(bad), String(bad)).toBeNull()
    }
  })

  it('uses another default country for local numbers when asked', () => {
    expect(normalizeWhatsAppNumber('081 458 2715', '27')).toBe('27814582715')
  })

  it('labels a number with a plus', () => {
    expect(whatsAppNumberLabel('27814582715')).toBe('+27814582715')
  })
})

describe('M-Pesa number check is unchanged and stays Kenyan only', () => {
  it('still rejects a South African number', () => {
    expect(normalizeCustomerPhone('+27 81 458 2715')).toBeNull()
    expect(normalizeCustomerPhone('0712345678')).toBe('254712345678')
  })
})
