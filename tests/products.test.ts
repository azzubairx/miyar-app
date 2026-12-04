import { describe, expect, it, vi } from 'vitest';
import { cosmeticIngredients, foodAdditives, meta } from '../src/database';
import { evaluateFood } from '../src/lib/food/evaluate';
import { evaluateCosmetics } from '../src/lib/cosmetics/evaluate';
import {
  buildLookupUrl,
  createRateLimiter,
  lookupProduct,
  mapFactsProduct,
} from '../src/lib/products/providers/openfacts';
import { quickVerdict } from '../src/lib/products/verdict';
import { buildFoodInput } from '../src/lib/products/evaluate';
import { makeFoodProduct } from './helpers';

const nutella = {
  code: '3017620422003',
  product_name: 'Nutella',
  brands: 'Ferrero',
  quantity: '400 g',
  ingredients_text: 'sugar, palm oil, hazelnuts, cocoa',
  product_type: 'food',
  categories_tags: ['en:breakfasts', 'en:spreads'],
  nutriments: {
    'energy-kj_100g': 2252,
    'fat_100g': 30.9,
    'saturated-fat_100g': 10.6,
    'carbohydrates_100g': 57.5,
    'sugars_100g': 56.3,
    'proteins_100g': 6.3,
    'fiber_100g': 0,
    'fruits-vegetables-nuts-estimate-from-ingredients_100g': 0,
    sodium_100g: 0.0428,
  },
  image_front_url: 'https://images.openfoodfacts.org/example.jpg',
  last_modified_t: 1700000000,
};

describe('Open Food Facts mapping', () => {
  it('maps a food product without importing external scores', () => {
    const record = mapFactsProduct(nutella, '3017620422003');
    expect(record.kind).toBe('food');
    expect(record.name).toBe('Nutella');
    expect(record.source).toBe('open_food_facts');
    expect(record.license).toBe('ODbL-1.0');
    expect(record.nutrition?.sodium_mg).toBe(43);
    expect(record.nutrition?.sugars_total_g).toBe(56.3);
    expect(record.imageLicense).toBe('CC-BY-SA');
    expect(record.usedFields).not.toContain('nutriscore_grade');
    expect(record.foodType).toBe('food');
  });

  it('reads a drink from its categories or volume', () => {
    const record = mapFactsProduct(
      {
        ...nutella,
        quantity: '330 ml',
        categories_tags: ['en:beverages', 'en:sodas'],
      },
      '3017620422003',
    );
    expect(record.foodType).toBe('drink');
  });

  it('classifies a beauty product and infers rinse-off use', () => {
    const record = mapFactsProduct(
      {
        code: '8006540882351',
        product_name: 'Shampoo',
        product_type: 'beauty',
        categories_tags: ['en:shampoos', 'en:hair-care'],
        ingredients_text: 'Aqua, Sodium Laureth Sulfate',
        quantity: '250 ml',
      },
      '8006540882351',
    );
    expect(record.kind).toBe('cosmetics');
    expect(record.source).toBe('open_beauty_facts');
    expect(record.application).toBe('rinse-off');
    expect(record.area).toBe('hair');
    expect(record.nutrition).toBeUndefined();
  });

  it('marks a general product as outside the evaluation scope', () => {
    const record = mapFactsProduct(
      { code: '1234567890123', product_name: 'Battery', product_type: 'product' },
      '1234567890123',
    );
    expect(record.kind).toBe('other');
    expect(record.source).toBe('open_products_facts');
  });

  it('builds a lookup URL that asks for all product types and no scores', () => {
    const url = buildLookupUrl('3017620422003');
    expect(url).toContain('product_type=all');
    expect(url).toContain('3017620422003');
    expect(url).toContain('ingredients_text');
    expect(url).not.toContain('nutriscore');
    expect(url).not.toContain('nova_group');
  });

  it('treats a 404 as not found rather than a network error', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 404 })) as unknown as typeof fetch;
    const result = await lookupProduct('3017620422003', { fetchImpl });
    expect(result).toEqual({ kind: 'not_found' });
  });

  it('returns the mapped product for a successful response', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ status: 'success', product: nutella }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    ) as unknown as typeof fetch;
    const result = await lookupProduct('3017620422003', { fetchImpl });
    expect(result.kind).toBe('found');
    if (result.kind === 'found') {
      expect(result.product.name).toBe('Nutella');
    }
  });
});

describe('product evaluation and quick verdict', () => {
  it('evaluates a mapped food record with the bundled engine', () => {
    const record = mapFactsProduct(nutella, '3017620422003');
    const input = buildFoodInput(record);
    expect(input.name).toBe('Nutella');
    expect(input.nutritionBasis).toBe('100g');
    const result = evaluateFood(input, foodAdditives, meta.version);
    expect(result.kind).toBe('food');
    expect(quickVerdict(result).tone).toBe('attention');
  });

  it('returns a regulatory verdict when a prohibited additive is present', () => {
    const result = evaluateFood(
      makeFoodProduct({ ingredientsText: 'سكر، E171، نشاء' }),
      foodAdditives,
      meta.version,
    );
    const verdict = quickVerdict(result);
    expect(verdict.tone).toBe('danger');
    expect(verdict.title_ar).toContain('محظور');
  });

  it('returns an insufficient-data verdict when nutrients are missing', () => {
    const result = evaluateFood(
      makeFoodProduct({
        nutrition: {
          energy_kj: null,
          fat_saturated_g: null,
          sugars_total_g: null,
          sodium_mg: null,
          fruit_veg_nuts_percent: null,
          fibre_g: null,
          protein_g: null,
        },
      }),
      foodAdditives,
      meta.version,
    );
    expect(quickVerdict(result).tone).toBe('unknown');
  });
});

describe('verdict guards against empty labels', () => {
  it('does not call an empty food ingredient list safe', () => {
    const result = evaluateFood(makeFoodProduct({ ingredientsText: '' }), foodAdditives, meta.version);
    expect(quickVerdict(result).tone).toBe('unknown');
  });

  it('does not call an empty cosmetic ingredient list safe', () => {
    const result = evaluateCosmetics(
      {
        name: 'منتج بلا مكونات',
        brand: '',
        productType: 'face-cream',
        category: '',
        application: 'leave-on',
        area: 'face',
        ingredientsText: '',
        concentrations: {},
        warnings: '',
      },
      cosmeticIngredients,
      meta.version,
    );
    expect(quickVerdict(result).tone).toBe('unknown');
  });
});

describe('local rate limiter', () => {
  it('allows 15 reads in a minute and then reports a countdown', () => {
    const limiter = createRateLimiter(15, 60_000);
    const start = 1_000_000;
    for (let index = 0; index < 15; index += 1) {
      expect(limiter.waitSeconds(start + index * 1000)).toBe(0);
      limiter.record(start + index * 1000);
    }
    expect(limiter.waitSeconds(start + 15_000)).toBeGreaterThan(0);
    // The oldest request leaves the window after 60 seconds.
    expect(limiter.waitSeconds(start + 60_001)).toBe(0);
    limiter.reset();
    expect(limiter.waitSeconds(start + 60_001)).toBe(0);
  });

  it('keeps the limiter budget across retries', async () => {
    const limiter = createRateLimiter(1, 60_000);
    limiter.record();
    expect(limiter.waitSeconds()).toBeGreaterThan(0);
  });
});

describe('Arabic agreement in the quick verdict', () => {
  const cosmetic = (ingredientsText: string) =>
    evaluateCosmetics(
      {
        name: 'مستحضر اختبار',
        brand: '',
        productType: 'face-cream',
        category: '',
        application: 'leave-on',
        area: 'face',
        ingredientsText,
        concentrations: {},
        warnings: '',
      },
      cosmeticIngredients,
      meta.version,
    );

  it('describes a single restricted ingredient in the singular', () => {
    const verdict = quickVerdict(cosmetic('Aqua, Retinol'));
    expect(verdict.points_ar.join(' ')).toContain('مكوّن واحد مقيّد');
    expect(verdict.points_ar.join(' ')).not.toContain('1 مكوّنًا');
  });

  it('describes two restricted ingredients in the dual', () => {
    const verdict = quickVerdict(cosmetic('Aqua, Retinol, Salicylic Acid'));
    expect(verdict.points_ar.join(' ')).toContain('مكوّنان مقيّدان');
  });
});
