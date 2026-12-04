import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCoverageIndexes,
  matchAdditives,
  matchIngredient,
  type RawAdditiveIndex,
  type RawFoodIngredientIndex,
  type RawIngredientIndex,
} from '../src/database/coverage';
import { cosmeticIngredients, foodAdditives, meta } from '../src/database';
import { evaluateCosmetics } from '../src/lib/cosmetics/evaluate';
import { evaluateFood } from '../src/lib/food/evaluate';
import { quickVerdict } from '../src/lib/products/verdict';

const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(resolve(process.cwd(), path), 'utf8')) as T;

const ingredientRaw = readJson<RawIngredientIndex>(
  'src/database/generated/ingredients-index.json',
);
const additiveRaw = readJson<RawAdditiveIndex>('src/database/generated/additives-index.json');
const foodIngredientRaw = readJson<RawFoodIngredientIndex>(
  'src/database/generated/food-ingredients-index.json',
);
const indexes = buildCoverageIndexes(ingredientRaw, additiveRaw, foodIngredientRaw);

describe('coverage index', () => {
  it('carries the full CosIng inventory and the additive taxonomy', () => {
    expect(indexes.ingredients.count).toBeGreaterThan(30_000);
    expect(indexes.additives.count).toBeGreaterThan(600);
  });

  it('resolves an INCI name and its annex status', () => {
    const retinol = matchIngredient('Retinol', indexes.ingredients);
    expect(retinol?.name).toBe('RETINOL');
    expect(retinol?.status).toBe('restricted');
    expect(retinol?.annex).toBe('III/376');

    const titanium = matchIngredient('Titanium Dioxide (CI 77891)', indexes.ingredients);
    expect(titanium?.status).toBe('listed');
  });

  it('resolves an Arabic label name to the INCI entry', () => {
    const glycerin = matchIngredient('جليسرين', indexes.ingredients);
    expect(glycerin?.name).toBe('GLYCERIN');
  });

  it('matches E numbers and INS numbers in a label', () => {
    const { matches } = matchAdditives('Sugar, E 330, INS 102, water', indexes.additives);
    expect(matches.map((item) => item.entry.key).sort()).toEqual(['e102', 'e330']);
  });

  it('carries the food ingredient taxonomy as a separate layer', () => {
    expect(indexes.foodIngredients?.count).toBeGreaterThan(5_000);
  });
});

describe('evaluation with the coverage layer', () => {
  function cosmetic(ingredientsText: string) {
    return evaluateCosmetics(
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
      indexes.ingredients,
    );
  }

  it('raises attention for an Annex III ingredient instead of calling it unknown', () => {
    const result = cosmetic('Aqua, Thioglycolic Acid, Sodium Benzoate');
    const acid = result.ingredients.find((item) => item.raw === 'Thioglycolic Acid');
    expect(acid?.reference?.status).toBe('restricted');
    expect(result.unknownIngredients).toEqual([]);
    expect(result.counts.restricted).toBe(1);
    expect(result.counts.prohibited).toBe(0);
    expect(quickVerdict(result).tone).toBe('attention');
  });

  it('flags an Annex II ingredient as a regulatory signal', () => {
    const result = cosmetic('Aqua, Lead Acetate');
    const lead = result.ingredients.find((item) => item.raw === 'Lead Acetate');
    expect(lead?.reference?.status).toBe('prohibited');
    expect(quickVerdict(result).tone).toBe('danger');
  });

  it('keeps a listed preservative informational, not alarming', () => {
    const result = cosmetic('Aqua, Glycerin, Sodium Benzoate');
    expect(result.counts.restricted).toBe(0);
    expect(quickVerdict(result).tone).toBe('good');
  });

  it('identifies additives that have no curated card', () => {
    const result = evaluateFood(
      {
        name: 'منتج اختبار',
        brand: '',
        productType: 'food',
        category: '',
        packageSize: '',
        servingSize: '',
        ingredientsText: 'Sugar, E 330, E 102',
        nutritionBasis: '100g',
        density_g_per_ml: null,
        nutrition: {},
      },
      foodAdditives,
      meta.version,
      indexes.additives,
    );
    const labels = result.additives.map((item) =>
      item.entry?.kind === 'food_additive' ? item.entry.e_number : (item.reference?.label ?? ''),
    );
    expect(labels).toContain('E 102');
    expect(labels).toContain('E 330');
    expect(result.unknownIngredients).not.toContain('E 330');
    expect(result.unknownIngredients).not.toContain('E 102');
  });

  it('recognises ordinary food names without turning them into additives', () => {
    const result = evaluateFood(
      {
        name: 'منتج اختبار',
        brand: '',
        productType: 'food',
        category: '',
        packageSize: '',
        servingSize: '',
        ingredientsText: 'Sugar, Palm oil, Hazelnuts, Skimmed milk powder, Cocoa powder',
        nutritionBasis: '100g',
        density_g_per_ml: null,
        nutrition: {},
      },
      foodAdditives,
      meta.version,
      indexes.additives,
      indexes.foodIngredients,
    );

    expect(result.additives).toEqual([]);
    expect(result.knownIngredients?.map((item) => item.raw)).toEqual([
      'Sugar',
      'Palm oil',
      'Hazelnuts',
      'Skimmed milk powder',
      'Cocoa powder',
    ]);
    expect(result.unknownIngredients).toEqual([]);
    expect(result.ingredients.every((item) => item.matched)).toBe(true);
  });

  it('keeps an unknown food name unknown instead of guessing', () => {
    const result = evaluateFood(
      {
        name: 'منتج اختبار',
        brand: '',
        productType: 'food',
        category: '',
        packageSize: '',
        servingSize: '',
        ingredientsText: 'Sugar, Zorblax extract',
        nutritionBasis: '100g',
        density_g_per_ml: null,
        nutrition: {},
      },
      foodAdditives,
      meta.version,
      indexes.additives,
      indexes.foodIngredients,
    );

    expect(result.knownIngredients?.map((item) => item.raw)).toEqual(['Sugar']);
    expect(result.unknownIngredients).toEqual(['Zorblax extract']);
  });

  it('reads an Arabic label with percentages, articles and a denial claim', () => {
    const result = evaluateFood(
      {
        name: 'منتج اختبار',
        brand: '',
        productType: 'food',
        category: '',
        packageSize: '',
        servingSize: '',
        ingredientsText:
          'سكر، زيت نخيل، بندق 13٪، كاكاو قليل الدهن 7.4٪، مسحوق حليب منزوع الدسم 6.6٪، مسحوق WHEY، فانيلين، بدون غلوتين',
        nutritionBasis: '100g',
        density_g_per_ml: null,
        nutrition: {},
      },
      foodAdditives,
      meta.version,
      indexes.additives,
      indexes.foodIngredients,
    );

    expect(result.knownIngredients?.map((item) => item.raw)).toEqual([
      'سكر',
      'زيت نخيل',
      'بندق 13٪',
      'كاكاو قليل الدهن 7.4٪',
      'مسحوق حليب منزوع الدسم 6.6٪',
      'مسحوق WHEY',
      'فانيلين',
    ]);
    expect(result.unknownIngredients).toEqual(['بدون غلوتين']);
  });
});
