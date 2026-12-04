import type { CoverageReference } from '../types';
import { normalizeText } from '../lib/normalize';

/**
 * The food-ingredient coverage layer. It comes from the Open Food Facts
 * ingredients taxonomy (ODbL-1.0) and answers a narrow question: is this label
 * name a known ingredient, and is it marked vegan or vegetarian?
 *
 * It never produces a safety verdict, an ADI, or a regulatory status. Curated
 * additive records remain the only source of a food verdict.
 */

export type FoodFlag = 'yes' | 'no' | 'maybe' | null;

export interface FoodIngredientEntry {
  key: string;
  name_en: string;
  name_ar: string;
  vegan: FoodFlag;
  vegetarian: FoodFlag;
}

export interface FoodIngredientIndex {
  byName: Map<string, FoodIngredientEntry>;
  names: string[];
  count: number;
}

export interface RawFoodIngredientIndex {
  entries: Array<[string, string, string, number, number]>;
}

const FLAGS: FoodFlag[] = [null, 'yes', 'no', 'maybe'];

function flag(value: number): FoodFlag {
  return FLAGS[value] ?? null;
}

/**
 * Arabic labels often carry the definite article while the taxonomy does not,
 * or the reverse ("زيت نخيل" against "زيت النخيل"). Removing it from every word
 * on both sides makes the two forms meet without touching the stored name.
 */
function stripArabicArticle(text: string): string {
  return text
    .split(' ')
    .map((word) => (word.startsWith('ال') && word.length > 3 ? word.slice(2) : word))
    .join(' ');
}

export function buildFoodIngredientIndex(raw: RawFoodIngredientIndex): FoodIngredientIndex {
  const byName = new Map<string, FoodIngredientEntry>();
  for (const [key, nameEn, nameAr, vegan, vegetarian] of raw.entries) {
    const entry: FoodIngredientEntry = {
      key,
      name_en: nameEn,
      name_ar: nameAr,
      vegan: flag(vegan),
      vegetarian: flag(vegetarian),
    };
    for (const name of [nameEn, nameAr]) {
      const normalized = normalizeText(name);
      if (normalized.length >= 2 && !byName.has(normalized)) byName.set(normalized, entry);
      const withoutArticle = stripArabicArticle(normalized);
      if (withoutArticle !== normalized && !byName.has(withoutArticle)) {
        byName.set(withoutArticle, entry);
      }
    }
  }
  return { byName, names: [...byName.keys()], count: raw.entries.length };
}

/** Leading qualifiers that do not change the ingredient identity. */
const QUALIFIERS = new Set([
  'organic',
  'natural',
  'pure',
  'fresh',
  'raw',
  'roasted',
  'toasted',
  'whole',
  'skimmed',
  'semi',
  'unsalted',
  'salted',
  'refined',
  'unrefined',
  'virgin',
  'extra',
  'partially',
  'hydrogenated',
  'concentrated',
  'powdered',
  'dried',
  'frozen',
  'cooked',
  'pasteurised',
  'pasteurized',
  'uht',
  'sterilised',
  'sterilized',
  'smoked',
  'sweetened',
  'unsweetened',
  'fortified',
  'enriched',
  'modified',
]);

function singular(word: string): string {
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(?:ches|shes|xes|zes|ses)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function clean(raw: string): string {
  const withoutParentheses = raw.replace(/\([^)]*\)/g, ' ');
  const withoutPercent = withoutParentheses.replace(/\d+(?:[.,]\d+)?\s*[%٪]/g, ' ');
  const withoutPrefix = withoutPercent.replace(/^[^:]{1,30}:\s*/, '');
  const normalized = normalizeText(withoutPrefix.replace(/[*†‡]/g, ' '))
    .replace(/(^|\s)\d+(?:[.,]\d+)?(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripArabicArticle(normalized);
}

/**
 * Resolves one ingredient token. Exact name, then a singular form, then the
 * token without leading qualifiers such as "organic" or "roasted". No fuzzy
 * substring search: a food label is short, and false positives are worse than
 * an honest unknown.
 */
export function matchFoodIngredient(
  raw: string,
  index: FoodIngredientIndex,
): FoodIngredientEntry | null {
  const normalized = clean(raw);
  if (!normalized) return null;

  // A claim such as "بدون غلوتين" mentions an allergen to deny it. Matching it
  // as an ingredient would invert the label's meaning.
  if (/^(بدون|خال|خالي|لا يحتوي|لا يحتوى|غير يحتوي)(\s|$)/.test(normalized)) return null;

  const direct = index.byName.get(normalized);
  if (direct) return direct;

  const words = normalized.split(' ');
  const last = words[words.length - 1] ?? '';
  const singularLast = singular(last);
  if (singularLast !== last) {
    const candidate = index.byName.get([...words.slice(0, -1), singularLast].join(' '));
    if (candidate) return candidate;
  }

  let start = 0;
  while (start < words.length - 1 && QUALIFIERS.has(words[start] ?? '')) start += 1;
  if (start > 0) {
    const stripped = words.slice(start).join(' ');
    const candidate = index.byName.get(stripped);
    if (candidate) return candidate;
    const strippedLast = stripped.split(' ').at(-1) ?? '';
    const strippedSingular = singular(strippedLast);
    if (strippedSingular !== strippedLast) {
      const retry = index.byName.get(
        [...stripped.split(' ').slice(0, -1), strippedSingular].join(' '),
      );
      if (retry) return retry;
    }
  }

  // Arabic labels often add a descriptive tail that the taxonomy does not
  // carry: "كاكاو قليل الدهن", "مسحوق حليب منزوع الدسم". The longest known name
  // inside the token is the safest bridge, and the length floor keeps a short
  // generic word from swallowing a longer phrase. English labels are matched
  // exactly above, because a loose substring such as "extract" would turn an
  // unknown name into a false positive.
  if (/[\u0600-\u06FF]/.test(normalized)) {
    const padded = ` ${normalized} `;
    let bestName = '';
    let bestEntry: FoodIngredientEntry | null = null;
    for (const name of index.names) {
      if (name.length < 3 || name.length <= bestName.length) continue;
      if (padded.includes(` ${name} `)) {
        const entry = index.byName.get(name);
        if (entry) {
          bestName = name;
          bestEntry = entry;
        }
      }
    }
    if (bestEntry) return bestEntry;
  }

  return null;
}

export function foodCoverageReference(entry: FoodIngredientEntry): CoverageReference {
  const flags: string[] = [];
  if (entry.vegan === 'yes') flags.push('نباتي');
  else if (entry.vegan === 'no') flags.push('غير نباتي');
  else if (entry.vegan === 'maybe') flags.push('نباتي محتمل');
  if (entry.vegetarian === 'yes') flags.push('صالح للنباتيين');
  else if (entry.vegetarian === 'no') flags.push('غير صالح للنباتيين');

  return {
    kind: 'coverage',
    name: entry.name_ar || entry.name_en,
    status: 'unlisted',
    status_label_ar: 'مكوّن غذائي معروف',
    functions_ar: [],
    note_ar: `اسم معروف في تصنيف Open Food Facts${flags.length > 0 ? ` (${flags.join('، ')})` : ''}. الفهرس يثبت الاسم فقط، ولا يقدّم حكمًا تنظيميًا أو تقييمًا صحيًا.`,
    reference_ids: [],
  };
}
