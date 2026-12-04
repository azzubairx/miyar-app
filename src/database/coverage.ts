import type { CoverageReference, CoverageStatus } from '../types';
import { normalizeText, splitIngredientList, stripCiParenthetical } from '../lib/normalize';
import {
  buildFoodIngredientIndex,
  type FoodFlag,
  type FoodIngredientIndex,
  type RawFoodIngredientIndex,
} from './food-coverage';

export type { FoodFlag, FoodIngredientEntry, FoodIngredientIndex, RawFoodIngredientIndex } from './food-coverage';

/**
 * The coverage index is a second, deliberately weaker layer under the curated
 * knowledge base. It answers "do we know this name, what is it for, and where
 * does it stand in the regulation?" without pretending to have a full Arabic
 * evaluation. The verdict engine never upgrades an index row to "safe".
 */

export interface IngredientIndexEntry extends CoverageReference {
  key: string;
  token: string;
}

export interface AdditiveIndexEntry extends CoverageReference {
  key: string;
  label: string;
  name_en: string;
  classes_ar: string[];
  /** Acceptable daily intake in mg per kg of body weight per day, when recorded. */
  adi: number | null;
  overexposure: 'none' | 'moderate' | 'high' | null;
  above_adi: boolean;
  vegan: FoodFlag;
  vegetarian: FoodFlag;
}

export interface IngredientIndex {
  byKey: Map<string, IngredientIndexEntry>;
  byToken: Map<string, IngredientIndexEntry[]>;
  aliases: Map<string, string>;
  count: number;
}

export interface AdditiveIndex {
  byKey: Map<string, AdditiveIndexEntry>;
  byName: Map<string, AdditiveIndexEntry>;
  count: number;
}

export interface RawIngredientIndex {
  statuses: CoverageStatus[];
  functions: string[];
  aliases: Array<[string, string]>;
  entries: Array<[string, string, number[], number, string, string]>;
}

export interface RawAdditiveIndex {
  classes: string[];
  entries: Array<
    [string, string, string, string, number[], number | null, number | null, number, number, number]
  >;
}

const STATUS_PRESENTATION: Record<
  CoverageStatus,
  { label: string; severity: 'info' | 'attention' | 'regulatory' | 'insufficient' }
> = {
  prohibited: { label: 'محظور في اللائحة', severity: 'regulatory' },
  restricted: { label: 'مقيد بشروط', severity: 'attention' },
  conditional: { label: 'يحتاج مراجعة تنظيمية', severity: 'attention' },
  not_authorised: { label: 'غير مسموح في هذه الفئة', severity: 'attention' },
  listed: { label: 'مدرج في الملاحق المسموح بها', severity: 'info' },
  unlisted: { label: 'لا قيد في الملاحق المغطاة', severity: 'info' },
};

function noteFor(status: CoverageStatus, annex: string, secondary: string): string {
  const extra = secondary ? ` ويظهر أيضًا في ${secondary}` : '';
  switch (status) {
    case 'prohibited':
      return `مدرج في الملحق II (المواد المحظورة) تحت الرقم ${annex}${extra}. لا يجوز استخدامه في مستحضرات التجميل في الاتحاد الأوروبي.`;
    case 'restricted':
      return `مدرج في الملحق III (المواد المقيدة) تحت الرقم ${annex}${extra}. الاستخدام مسموح بحدود تركيز وشروط، ولا يمكن التحقق منها دون بيانات التركيز.`;
    case 'listed':
      return `مدرج في الملحق ${annex?.split('/')[0] ?? ''} ضمن القوائم المسموح بها${extra}. الإدراج يعني سماحًا مشروطًا، لا سلامة مطلقة.`;
    case 'not_authorised':
      return 'لا يرد ضمن المواد الحافظة المسموح بها في الملحق V.';
    case 'conditional':
      return 'تنبيه مراجعة: قد ينطبق عليه مدخل في الملحق II. راجع النص الرسمي قبل إصدار حكم.';
    default:
      return 'غير مدرج في الملاحق II–VI التي يغطيها هذا الفهرس. الإدراج في CosIng ليس تقييم سلامة.';
  }
}

function buildIngredientIndex(raw: RawIngredientIndex): IngredientIndex {
  const byKey = new Map<string, IngredientIndexEntry>();
  const byToken = new Map<string, IngredientIndexEntry[]>();

  for (const [key, name, functions, statusIndex, annex, secondary] of raw.entries) {
    const status = raw.statuses[statusIndex] ?? 'unlisted';
    const presentation = STATUS_PRESENTATION[status];
    const entry: IngredientIndexEntry = {
      kind: 'coverage',
      key,
      token: key.split(' ')[0] ?? key,
      name,
      status,
      status_label_ar: presentation.label,
      functions_ar: functions.map((index) => raw.functions[index]).filter(Boolean),
      annex,
      note_ar: noteFor(status, annex, secondary),
      reference_ids: ['REF-COSING', 'REF-EU-1223-2009'],
    };
    byKey.set(key, entry);
    const token = entry.token;
    const bucket = byToken.get(token);
    if (bucket) bucket.push(entry);
    else byToken.set(token, [entry]);
  }

  return {
    byKey,
    byToken,
    aliases: new Map(raw.aliases),
    count: raw.entries.length,
  };
}

function buildAdditiveIndex(raw: RawAdditiveIndex): AdditiveIndex {
  const byKey = new Map<string, AdditiveIndexEntry>();
  const byName = new Map<string, AdditiveIndexEntry>();

  const flags: FoodFlag[] = [null, 'yes', 'no', 'maybe'];
  const risks: Array<AdditiveIndexEntry['overexposure']> = ['none', 'moderate', 'high'];

  for (const [
    key,
    label,
    nameEn,
    nameAr,
    classes,
    adi,
    risk,
    aboveAdi,
    vegan,
    vegetarian,
  ] of raw.entries) {
    const classesAr = classes.map((index) => raw.classes[index]).filter(Boolean);
    const overexposure = risk === null ? null : (risks[risk] ?? null);
    const notes: string[] = [
      'بيانات تعريفية من تصنيف Open Food Facts ورقم E. لا تمنح هذه الطبقة حكمًا تنظيميًا.',
    ];
    if (adi !== null) {
      notes.push(
        `المدخول اليومي المقبول المسجل في التصنيف: ${adi} ملغم لكل كيلوغرام من وزن الجسم يوميًا.`,
      );
    }
    if (aboveAdi) {
      notes.push('تشير بيانات التصنيف إلى تجاوز المدخول المقبول لدى فئة أو أكثر من السكان.');
    }
    if (overexposure === 'high') {
      notes.push('يصنّف التصنيف خطر تجاوز المدخول بأنه مرتفع.');
    } else if (overexposure === 'moderate') {
      notes.push('يصنّف التصنيف خطر تجاوز المدخول بأنه متوسط.');
    }
    const veganLabel = flags[vegan] ?? null;
    const vegetarianLabel = flags[vegetarian] ?? null;
    if (veganLabel === 'yes') notes.push('مصنّف نباتيًا في التصنيف.');
    else if (veganLabel === 'no') notes.push('غير نباتي في التصنيف.');
    if (vegetarianLabel === 'yes') notes.push('صالح للنباتيين.');
    else if (vegetarianLabel === 'no') notes.push('غير صالح للنباتيين.');

    const entry: AdditiveIndexEntry = {
      kind: 'coverage',
      key,
      label,
      name: nameAr || nameEn || label,
      name_en: nameEn || label,
      classes_ar: classesAr,
      status: 'unlisted',
      status_label_ar: aboveAdi || overexposure === 'high' ? 'بيانات تعريفية مع تنبيه تعرض' : 'بيانات تعريفية',
      functions_ar: classesAr,
      note_ar: notes.join(' '),
      reference_ids: ['REF-EU-1333-2008'],
      adi,
      overexposure,
      above_adi: aboveAdi === 1,
      vegan: veganLabel,
      vegetarian: vegetarianLabel,
    };
    byKey.set(key, entry);
    const normalized = normalizeText(nameEn);
    if (normalized.length >= 5) byName.set(normalized, entry);
  }

  return { byKey, byName, count: raw.entries.length };
}

export interface CoverageIndexes {
  ingredients?: IngredientIndex;
  additives?: AdditiveIndex;
  foodIngredients?: FoodIngredientIndex;
}

export function buildCoverageIndexes(
  ingredients: RawIngredientIndex,
  additives: RawAdditiveIndex,
  foodIngredients?: RawFoodIngredientIndex,
): CoverageIndexes & { ingredients: IngredientIndex; additives: AdditiveIndex } {
  return {
    ingredients: buildIngredientIndex(ingredients),
    additives: buildAdditiveIndex(additives),
    ...(foodIngredients ? { foodIngredients: buildFoodIngredientIndex(foodIngredients) } : {}),
  };
}

/**
 * Resolves one label token against the INCI inventory. Exact matches first,
 * then a bounded token search so a label such as "Sodium Laureth Sulfate
 * (SLS)" still resolves without scanning all 33,000 rows.
 */
export function matchIngredient(raw: string, index: IngredientIndex): IngredientIndexEntry | null {
  const cleaned = stripCiParenthetical(raw);
  const normalized = normalizeText(cleaned);
  if (!normalized) return null;

  const direct = index.byKey.get(normalized);
  if (direct) return direct;

  const alias = index.aliases.get(normalized);
  if (alias) {
    const target = index.byKey.get(alias);
    if (target) return target;
  }

  // A parenthetical or a trailing qualifier often surrounds the INCI name.
  const stripped = normalized.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (stripped !== normalized) {
    const target = index.byKey.get(stripped) ?? index.byKey.get(index.aliases.get(stripped) ?? '');
    if (target) return target;
  }

  const candidates = index.byToken.get(normalized.split(' ')[0] ?? '') ?? [];
  let best: IngredientIndexEntry | null = null;
  for (const candidate of candidates) {
    if (candidate.key.length < 5) continue;
    if (normalized.includes(candidate.key) || candidate.key.includes(normalized)) {
      if (!best || candidate.key.length > best.key.length) best = candidate;
    }
  }
  return best;
}

export interface AdditiveMatch {
  raw: string;
  position: number;
  entry: AdditiveIndexEntry;
  concentration_percent: number | null;
}

const E_TOKEN = /\b(?:E|INS)\s?(\d{3,4}[a-z]*)\b/gi;

/**
 * Finds additive coverage for a label. Only E-number tokens and exact names
 * are accepted: fuzzy name matching on food labels produces false positives
 * ("natural flavouring" is not an additive row).
 */
export function matchAdditives(
  ingredientsText: string,
  index: AdditiveIndex,
): { matches: AdditiveMatch[]; matchedTokens: Set<string> } {
  const tokens = splitIngredientList(ingredientsText);
  const matches: AdditiveMatch[] = [];
  const matchedTokens = new Set<string>();
  const seen = new Set<string>();

  tokens.forEach((token, position) => {
    const normalized = normalizeText(token.raw);

    for (const found of token.raw.matchAll(E_TOKEN)) {
      const key = `e${found[1].toLowerCase()}`;
      const entry = index.byKey.get(key);
      if (!entry || seen.has(key)) continue;
      seen.add(key);
      matches.push({
        raw: token.raw,
        position,
        entry,
        concentration_percent: token.concentration,
      });
      matchedTokens.add(normalized);
    }

    if (normalized.length >= 5) {
      const named = index.byName.get(normalized);
      if (named && !seen.has(named.key)) {
        seen.add(named.key);
        matches.push({
          raw: token.raw,
          position,
          entry: named,
          concentration_percent: token.concentration,
        });
        matchedTokens.add(normalized);
      }
    }
  });

  return { matches, matchedTokens };
}
