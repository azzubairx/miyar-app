import { describe, expect, it } from 'vitest';
import { arabicQuantity } from '../src/lib/arabic-count';

const forms = {
  one: 'مكوّن واحد',
  two: 'مكوّنان',
  few: 'مكوّنات',
  many: 'مكوّنًا',
};

describe('Arabic number agreement', () => {
  it('uses the singular for one and the dual for two', () => {
    expect(arabicQuantity(1, forms)).toBe('مكوّن واحد');
    expect(arabicQuantity(2, forms)).toBe('مكوّنان');
  });

  it('uses the plural for three to ten', () => {
    expect(arabicQuantity(3, forms)).toBe('3 مكوّنات');
    expect(arabicQuantity(10, forms)).toBe('10 مكوّنات');
  });

  it('uses the accusative singular from eleven upward', () => {
    expect(arabicQuantity(11, forms)).toBe('11 مكوّنًا');
    expect(arabicQuantity(23, forms)).toBe('23 مكوّنًا');
  });
});
