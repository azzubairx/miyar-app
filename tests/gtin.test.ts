import { describe, expect, it } from 'vitest';
import { gs1CheckDigit } from '../src/lib/imaging/barcode-format';
import { canonicalGtin, hasValidCheckDigit, normalizeGtin } from '../src/lib/products/gtin';

describe('GTIN normalization', () => {
  it('keeps a valid EAN-13 as the canonical code', () => {
    const result = normalizeGtin('4006381333931');
    expect(result).toMatchObject({
      valid: true,
      format: 'EAN-13',
      normalized: '4006381333931',
      internal: false,
    });
  });

  it('converts UPC-A to a zero-prefixed GTIN-13', () => {
    const result = normalizeGtin('036000291452');
    expect(result.valid).toBe(true);
    expect(result.format).toBe('UPC-A');
    expect(result.normalized).toBe('0036000291452');
  });

  it('expands UPC-E before lookup and keeps leading zeros', () => {
    const result = normalizeGtin('04210005', 'UPCE');
    expect(result.valid).toBe(true);
    expect(result.normalized).toHaveLength(13);
    expect(result.normalized.startsWith('00')).toBe(true);
  });

  it('rejects a wrong check digit', () => {
    const result = normalizeGtin('4006381333930');
    expect(result.valid).toBe(false);
    expect(result.reason_ar).toContain('رقم التحقق');
  });

  it('flags restricted-distribution codes starting with 2', () => {
    const body = '200000000000';
    const code = `${body}${gs1CheckDigit(body)}`;
    const result = normalizeGtin(code);
    expect(result.valid).toBe(true);
    expect(result.internal).toBe(true);
    expect(result.reason_ar).toContain('داخلي');
  });

  it('accepts EAN-8 without padding it', () => {
    expect(normalizeGtin('96385074')).toMatchObject({
      valid: true,
      format: 'EAN-8',
      normalized: '96385074',
    });
  });

  it('exposes a check-digit helper and a canonical converter', () => {
    expect(hasValidCheckDigit('4006381333931')).toBe(true);
    expect(hasValidCheckDigit('4006381333930')).toBe(false);
    expect(canonicalGtin('036000291452', 'UPC-A')).toBe('0036000291452');
  });
});
