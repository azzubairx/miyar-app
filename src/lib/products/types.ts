import type { DataCompleteness, FoodNutritionInput } from '../../types';

export type ProductKind = 'food' | 'cosmetics' | 'petfood' | 'other';

export type ProductSource =
  | 'open_food_facts'
  | 'open_beauty_facts'
  | 'open_products_facts';

/**
 * One normalized product, independent of the provider that answered. The
 * curated knowledge base stays local; this record only carries label facts.
 */
export interface ProductRecord {
  gtin: string;
  kind: ProductKind;
  name: string;
  brand: string;
  quantity?: string;
  servingSize?: string;
  imageFrontUrl?: string;
  imageIngredientsUrl?: string;
  ingredientsText: string;
  nutrition?: Partial<FoodNutritionInput>;
  additiveTags: string[];
  categories: string[];
  labels: string[];
  allergens: string[];
  traces: string[];
  source: ProductSource;
  sourceUrl: string;
  license: 'ODbL-1.0';
  imageLicense?: 'CC-BY-SA';
  fetchedAt: string;
  lastModifiedAt?: string;
  completeness: DataCompleteness;
  usedFields: string[];
  /** Food only: null means the label does not settle drink vs solid. */
  foodType?: 'food' | 'drink' | null;
  /** Cosmetics only. */
  application?: 'leave-on' | 'rinse-off';
  area?: string;
  /** Evaluation id created from this record, when one exists. */
  evaluationId?: string;
}

export type ProductLookup =
  | { kind: 'found'; product: ProductRecord }
  | { kind: 'not_found' }
  | {
      kind: 'error';
      reason: 'rate_limited' | 'server' | 'timeout' | 'network';
      retryAfterSeconds?: number;
    };

export interface LookupOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  userAgent?: string;
}
