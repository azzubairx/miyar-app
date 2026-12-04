import { cosmeticIngredients, foodAdditives, meta } from '../../database';
import { evaluateCosmetics } from '../cosmetics/evaluate';
import { evaluateFood } from '../food/evaluate';
import type {
  CosmeticsProductInput,
  EvaluationResult,
  FoodProductInput,
} from '../../types';
import type { ProductRecord } from './types';
import type { CoverageIndexes } from '../../database/coverage';

const COSMETIC_TYPE_RULES: Array<[string[], string]> = [
  [['shampoo'], 'shampoo'],
  [['conditioner'], 'conditioner'],
  [['sunscreen', 'sun-care', 'sunblock'], 'sunscreen'],
  [['toothpaste', 'tooth'], 'toothpaste'],
  [['deodorant', 'antiperspirant'], 'deodorant'],
  [['shower', 'body-wash', 'gel-douche'], 'body-wash'],
  [['soap', 'hand-wash'], 'hand-soap'],
  [['face-cream', 'face-care', 'serum', 'moisturizer'], 'face-cream'],
  [['body-lotion', 'body-cream', 'body-milk'], 'body-lotion'],
  [['hair-dye', 'hair-color', 'coloration'], 'hair-dye'],
  [['nail', 'manicure'], 'nail-polish'],
  [['perfume', 'fragrance', 'eau-de'], 'perfume'],
  [['baby', 'infant'], 'baby'],
];

function categoryLabel(categories: string[]): string {
  const first = categories.find((tag) => tag.includes(':'));
  if (!first) return '';
  const [, value] = first.split(':');
  return value ? value.replace(/-/g, ' ') : '';
}

export function inferCosmeticType(categories: string[]): string {
  const haystack = categories.join(' ').toLowerCase();
  for (const [tokens, value] of COSMETIC_TYPE_RULES) {
    if (tokens.some((token) => haystack.includes(token))) return value;
  }
  return 'other';
}

export function buildFoodInput(record: ProductRecord): FoodProductInput {
  const productType = record.foodType === 'drink' ? 'drink' : 'food';
  return {
    name: record.name,
    brand: record.brand,
    productType,
    category: categoryLabel(record.categories),
    packageSize: record.quantity ?? '',
    servingSize: record.servingSize ?? '',
    ingredientsText: record.ingredientsText,
    nutritionBasis: productType === 'drink' ? '100ml' : '100g',
    density_g_per_ml: null,
    nutrition: record.nutrition ?? {},
  };
}

export function buildCosmeticsInput(record: ProductRecord): CosmeticsProductInput {
  return {
    name: record.name,
    brand: record.brand,
    productType: inferCosmeticType(record.categories),
    category: categoryLabel(record.categories),
    application: record.application ?? 'leave-on',
    area: record.area ?? 'body',
    ingredientsText: record.ingredientsText,
    concentrations: {},
    warnings: '',
  };
}

/** Evaluates a stored product with the bundled engines. Null for unsupported kinds. */
export function evaluateProductRecord(
  record: ProductRecord,
  coverage?: CoverageIndexes,
): EvaluationResult | null {
  if (record.kind === 'food') {
    return evaluateFood(
      buildFoodInput(record),
      foodAdditives,
      meta.version,
      coverage?.additives,
      coverage?.foodIngredients,
    );
  }
  if (record.kind === 'cosmetics') {
    return evaluateCosmetics(
      buildCosmeticsInput(record),
      cosmeticIngredients,
      meta.version,
      coverage?.ingredients,
    );
  }
  return null;
}
