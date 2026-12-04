import {
  barcodeDigits,
  expandUpcE,
  formatFromDecoder,
  gs1CheckDigit,
  validateBarcode,
  type RetailBarcodeFormat,
} from '../imaging/barcode-format';

/**
 * Canonical barcode handling for the product lookup layer.
 *
 * Retail scanners report the same product under several GTIN lengths. The
 * lookup code must be deterministic: UPC-A becomes a zero-prefixed GTIN-13,
 * UPC-E is expanded first, and a GTIN-14 that only pads a GTIN-13 is reduced
 * back to 13 digits. EAN-8 stays 8 digits because Open Food Facts indexes it
 * that way.
 */
export interface GtinInfo {
  raw: string;
  digits: string;
  format: RetailBarcodeFormat | null;
  /** The code sent to the product database. */
  normalized: string;
  valid: boolean;
  /** GS1 restricted-distribution code (starts with 2), not a global product. */
  internal: boolean;
  reason_ar: string;
}

function canonical(formatted: RetailBarcodeFormat, digits: string): string {
  if (formatted === 'UPC-A') return `0${digits}`;
  if (formatted === 'UPC-E') {
    const expanded = expandUpcE(digits);
    return expanded ? `0${expanded}` : digits;
  }
  if (formatted === 'GTIN-14' && digits.startsWith('0')) return digits.slice(-13);
  return digits;
}

export function normalizeGtin(input: string, decoderHint?: string | null): GtinInfo {
  const raw = (input ?? '').trim();
  const validation = validateBarcode(raw, decoderHint);
  const digits = validation.digits;
  const hintFormat = formatFromDecoder(decoderHint);
  const format = validation.format ?? hintFormat;

  if (!validation.valid || !format) {
    return {
      raw,
      digits,
      format,
      normalized: digits,
      valid: false,
      internal: false,
      reason_ar: validation.message_ar,
    };
  }

  const normalized = canonical(format, digits);
  const internal = normalized.length === 13 && normalized.startsWith('2');

  return {
    raw,
    digits,
    format,
    normalized,
    valid: true,
    internal,
    reason_ar: internal
      ? 'هذا باركود توزيع داخلي (يبدأ بالرقم 2)، ولا يرتبط بمنتج عالمي مسجّل.'
      : validation.message_ar,
  };
}

/** Converts a validated GTIN into the canonical code used for storage. */
export function canonicalGtin(digits: string, format?: RetailBarcodeFormat | null): string {
  const clean = barcodeDigits(digits);
  if (!clean) return '';
  const effective = format ?? inferFormat(clean);
  if (!effective) return clean;
  return canonical(effective, clean);
}

function inferFormat(digits: string): RetailBarcodeFormat | null {
  if (digits.length === 14) return 'GTIN-14';
  if (digits.length === 13) return 'EAN-13';
  if (digits.length === 12) return 'UPC-A';
  if (digits.length === 8) return 'EAN-8';
  return null;
}

/** True when the final digit matches the GS1 modulo-10 check digit. */
export function hasValidCheckDigit(digits: string): boolean {
  const clean = barcodeDigits(digits);
  if (clean.length < 2) return false;
  return gs1CheckDigit(clean.slice(0, -1)) === Number(clean[clean.length - 1]);
}
