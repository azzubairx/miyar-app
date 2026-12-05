import type { DataCompleteness, FoodNutritionInput } from '../../../types';
import type {
  LookupOptions,
  ProductKind,
  ProductLookup,
  ProductRecord,
  ProductSource,
} from '../types';

/**
 * Open Food Facts product opener, API v3.
 *
 * `product_type=all` lets one request resolve food, beauty and general
 * products: the public instance answers with a 302 to the correct server and
 * `fetch` follows it. Only label fields are requested. External scores
 * (Nutri-Score, NOVA, Eco-Score) are never requested and never stored.
 */
export const FACTS_ROOT = 'https://world.openfoodfacts.org';
const API_PATH = '/api/v3/product';
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3;
const RATE_LIMIT_MAX = 15;
const RATE_LIMIT_WINDOW_MS = 60_000;

/**
 * The public instance allows 15 reads per minute per IP. The app keeps the
 * same budget locally, so the user gets a countdown instead of a wall of 429s.
 */
export function createRateLimiter(max = RATE_LIMIT_MAX, windowMs = RATE_LIMIT_WINDOW_MS) {
  let timestamps: number[] = [];
  return {
    waitSeconds(now = Date.now()): number {
      timestamps = timestamps.filter((stamp) => now - stamp < windowMs);
      if (timestamps.length < max) return 0;
      const oldest = timestamps[0] ?? now;
      return Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    },
    record(now = Date.now()): void {
      timestamps.push(now);
    },
    reset(): void {
      timestamps = [];
    },
  };
}

export const lookupLimiter = createRateLimiter();

export const PRODUCT_FIELDS = [
  'code',
  'product_name',
  'product_name_ar',
  'product_name_en',
  'brands',
  'quantity',
  'serving_size',
  'ingredients_text',
  'ingredients_text_ar',
  'ingredients_text_en',
  'nutriments',
  'nutrition_data_per',
  'additives_tags',
  'additives_n',
  'categories_tags',
  'labels_tags',
  'allergens_tags',
  'traces_tags',
  'image_front_url',
  'image_ingredients_url',
  'product_type',
  'last_modified_t',
  'completeness',
];

const DRINK_CATEGORIES = [
  'beverage',
  'drink',
  'soda',
  'water',
  'juice',
  'tea',
  'coffee',
  'milk',
  'lemonade',
  'smoothie',
  'syrup',
];

const COSMETIC_CATEGORIES = [
  'cosmetic',
  'shampoo',
  'conditioner',
  'soap',
  'shower',
  'skincare',
  'skin-care',
  'lotion',
  'cream',
  'sunscreen',
  'sun-care',
  'deodorant',
  'toothpaste',
  'perfume',
  'makeup',
  'hair-care',
];

const RINSE_OFF_CATEGORIES = [
  'shampoo',
  'conditioner',
  'shower',
  'body-wash',
  'soap',
  'cleanser',
  'face-wash',
  'rinse',
];

const AREA_RULES: Array<[string[], string]> = [
  [['shampoo', 'conditioner', 'hair', 'scalp'], 'hair'],
  [['toothpaste', 'mouth', 'oral'], 'oral'],
  [['deodorant', 'antiperspirant', 'underarm'], 'underarms'],
  [['lip', 'lipstick'], 'lips'],
  [['nail', 'manicure'], 'nails'],
  [['shower', 'body', 'hand', 'foot'], 'body'],
  [['face', 'facial', 'skin', 'sunscreen', 'serum'], 'face'],
];

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function firstString(product: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = asString(product[key]);
    if (value) return value;
  }
  return '';
}

function classify(product: Record<string, unknown>, categories: string[]): ProductKind {
  const declared = asString(product.product_type).toLowerCase();
  if (declared === 'food') return 'food';
  if (declared === 'beauty' || declared === 'cosmetics') return 'cosmetics';
  if (declared === 'petfood') return 'petfood';
  if (declared === 'product') return 'other';

  const haystack = categories.join(' ').toLowerCase();
  if (COSMETIC_CATEGORIES.some((token) => haystack.includes(token))) return 'cosmetics';
  if (DRINK_CATEGORIES.some((token) => haystack.includes(token))) return 'food';
  if (haystack.includes('food') || haystack.includes('snack') || haystack.includes('dairy')) {
    return 'food';
  }
  return 'other';
}

function inferFoodType(
  categories: string[],
  quantity: string | undefined,
): 'food' | 'drink' | null {
  const haystack = categories.join(' ').toLowerCase();
  if (DRINK_CATEGORIES.some((token) => haystack.includes(token))) return 'drink';
  const measure = (quantity ?? '').toLowerCase();
  if (/\b(ml|cl|dl|l)\b/.test(measure) || /\d\s?(ml|cl|dl|l)$/.test(measure)) return 'drink';
  if (/\b(g|kg|mg)\b/.test(measure) || /\d\s?(g|kg|mg)$/.test(measure)) return 'food';
  return null;
}

function inferApplication(categories: string[]): 'leave-on' | 'rinse-off' {
  const haystack = categories.join(' ').toLowerCase();
  return RINSE_OFF_CATEGORIES.some((token) => haystack.includes(token)) ? 'rinse-off' : 'leave-on';
}

function inferArea(categories: string[]): string {
  const haystack = categories.join(' ').toLowerCase();
  for (const [tokens, area] of AREA_RULES) {
    if (tokens.some((token) => haystack.includes(token))) return area;
  }
  return 'body';
}

function mapNutrition(nutriments: Record<string, unknown>): Partial<FoodNutritionInput> {
  const sodiumGrams = toNumber(nutriments['sodium_100g']);
  return {
    energy_kj: toNumber(nutriments['energy-kj_100g']),
    energy_kcal: toNumber(nutriments['energy-kcal_100g']),
    fat_total_g: toNumber(nutriments['fat_100g']),
    fat_saturated_g: toNumber(nutriments['saturated-fat_100g']),
    fat_trans_g: toNumber(nutriments['trans-fat_100g']),
    carbohydrates_g: toNumber(nutriments['carbohydrates_100g']),
    sugars_total_g: toNumber(nutriments['sugars_100g']),
    sugars_added_g: toNumber(nutriments['added-sugars_100g']),
    fibre_g: toNumber(nutriments['fiber_100g']),
    fibre_type: null,
    protein_g: toNumber(nutriments['proteins_100g']),
    sodium_mg: sodiumGrams !== null ? Math.round(sodiumGrams * 1000) : null,
    salt_g: toNumber(nutriments['salt_100g']),
    fruit_veg_nuts_percent: toNumber(
      nutriments['fruits-vegetables-nuts-estimate-from-ingredients_100g'],
    ),
  };
}

function completenessOf(record: {
  name: string;
  ingredientsText: string;
  imageFrontUrl?: string;
  quantity?: string;
  nutrition?: Partial<FoodNutritionInput>;
  kind: ProductKind;
}): DataCompleteness {
  const missing: string[] = [];
  let present = 0;
  let total = 0;

  const check = (ok: boolean, label: string) => {
    total += 1;
    if (ok) present += 1;
    else missing.push(label);
  };

  check(Boolean(record.name), 'اسم المنتج');
  check(Boolean(record.ingredientsText), 'قائمة المكونات');
  check(Boolean(record.quantity), 'حجم العبوة');
  if (record.kind === 'food') {
    const nutritionCount = Object.values(record.nutrition ?? {}).filter(
      (value) => typeof value === 'number' && Number.isFinite(value),
    ).length;
    check(nutritionCount >= 3, 'القيم الغذائية');
  }
  check(Boolean(record.imageFrontUrl), 'صورة المنتج أمامه');

  const percent = total === 0 ? 0 : Math.round((present / total) * 100);
  return {
    percent,
    level: percent >= 80 ? 'complete' : percent >= 40 ? 'partial' : 'insufficient',
    missing_ar: missing,
    notes_ar:
      missing.length > 0
        ? ['حقول ناقصة في قاعدة البيانات المفتوحة، ولم تُقدَّر قيم بديلة.']
        : [],
  };
}

export function mapFactsProduct(
  product: Record<string, unknown>,
  requestedGtin: string,
): ProductRecord {
  const categories = toStringArray(product.categories_tags);
  const kind = classify(product, categories);
  const quantity = asString(product.quantity) || undefined;
  const name = firstString(product, ['product_name_ar', 'product_name', 'product_name_en']);
  const ingredientsText = firstString(product, [
    'ingredients_text_ar',
    'ingredients_text',
    'ingredients_text_en',
  ]);
  const imageFrontUrl = asString(product.image_front_url) || undefined;
  const imageIngredientsUrl = asString(product.image_ingredients_url) || undefined;
  const nutrition = mapNutrition((product.nutriments ?? {}) as Record<string, unknown>);
  const lastModified = toNumber(product.last_modified_t);
  const code = asString(product.code) || requestedGtin;

  const source: ProductSource =
    kind === 'food'
      ? 'open_food_facts'
      : kind === 'cosmetics'
        ? 'open_beauty_facts'
        : 'open_products_facts';

  const record: ProductRecord = {
    // Store under the canonical code we asked for, so a later scan hits the cache.
    gtin: requestedGtin,
    kind,
    name,
    brand: asString(product.brands),
    quantity,
    servingSize: asString(product.serving_size) || undefined,
    imageFrontUrl,
    imageIngredientsUrl,
    ingredientsText,
    nutrition: kind === 'food' ? nutrition : undefined,
    additiveTags: toStringArray(product.additives_tags),
    categories,
    labels: toStringArray(product.labels_tags),
    allergens: toStringArray(product.allergens_tags),
    traces: toStringArray(product.traces_tags),
    source,
    sourceUrl: `https://world.openfoodfacts.org/product/${code || requestedGtin}`,
    license: 'ODbL-1.0',
    imageLicense: imageFrontUrl ? 'CC-BY-SA' : undefined,
    fetchedAt: new Date().toISOString(),
    lastModifiedAt: lastModified ? new Date(lastModified * 1000).toISOString() : undefined,
    completeness: { percent: 0, level: 'insufficient', missing_ar: [], notes_ar: [] },
    usedFields: [...PRODUCT_FIELDS],
  };

  if (kind === 'food') record.foodType = inferFoodType(categories, quantity);
  if (kind === 'cosmetics') {
    record.application = inferApplication(categories);
    record.area = inferArea(categories);
  }
  record.completeness = completenessOf(record);
  return record;
}

function retryDelayMs(attempt: number, retryAfterSeconds?: number): number {
  if (retryAfterSeconds && retryAfterSeconds > 0) return retryAfterSeconds * 1000;
  const base = Math.min(4000, 500 * 2 ** attempt);
  return base + Math.floor(Math.random() * 250);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException('aborted', 'AbortError'));
      };
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

export function buildLookupUrl(gtin: string): string {
  const params = new URLSearchParams({
    product_type: 'all',
    lc: 'ar',
    tags_lc: 'ar',
    fields: PRODUCT_FIELDS.join(','),
  });
  return `${FACTS_ROOT}${API_PATH}/${encodeURIComponent(gtin)}?${params.toString()}`;
}

/**
 * Fetches one canonical GTIN. A 404 is a factual "not in the database", not a
 * network failure. Throttling and server faults are retried twice.
 */
export async function lookupProduct(
  gtin: string,
  options: LookupOptions = {},
): Promise<ProductLookup> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = buildLookupUrl(gtin);

  const localWait = lookupLimiter.waitSeconds();
  if (localWait > 0) {
    return { kind: 'error', reason: 'rate_limited', retryAfterSeconds: localWait };
  }

  let lastError: Extract<ProductLookup, { kind: 'error' }> = {
    kind: 'error',
    reason: 'network',
  };

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      lookupLimiter.record();
      const response = await fetchImpl(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'X-User-Agent': options.userAgent ?? 'Miyar/1.0 (+https://azzubair.ly/miyar-app/)',
        },
        credentials: 'omit',
        redirect: 'follow',
        referrerPolicy: 'no-referrer',
      });

      if (response.status === 404 || response.status === 400) return { kind: 'not_found' };

      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('Retry-After'));
        lastError = {
          kind: 'error',
          reason: 'rate_limited',
          retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : undefined,
        };
        if (attempt < MAX_ATTEMPTS - 1) {
          await sleep(retryDelayMs(attempt, lastError.retryAfterSeconds), options.signal);
          continue;
        }
        return lastError;
      }

      if (!response.ok) {
        lastError = { kind: 'error', reason: 'server' };
        if (attempt < MAX_ATTEMPTS - 1) {
          await sleep(retryDelayMs(attempt), options.signal);
          continue;
        }
        return lastError;
      }

      const body = (await response.json()) as {
        status?: string;
        product?: Record<string, unknown> | null;
      };
      if (body.status === 'failure' || !body.product) return { kind: 'not_found' };
      return { kind: 'found', product: mapFactsProduct(body.product, gtin) };
    } catch {
      lastError = {
        kind: 'error',
        reason: controller.signal.aborted && !options.signal?.aborted ? 'timeout' : 'network',
      };
      if (options.signal?.aborted) return lastError;
      if (attempt < MAX_ATTEMPTS - 1) {
        try {
          await sleep(retryDelayMs(attempt), options.signal);
        } catch {
          return lastError;
        }
        continue;
      }
      return lastError;
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  return lastError;
}
