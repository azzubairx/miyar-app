import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';
import { normalizeText } from '../src/lib/normalize';

/**
 * Builds the coverage index that sits under the curated knowledge base.
 *
 * Two layers, never mixed:
 *   1. Curated records: hand-reviewed Arabic content, regulatory conditions,
 *      limits and scientific assessments. They decide the verdict.
 *   2. Coverage index: the official names, functions and annex membership of
 *      the wider inventory. It tells the user that an ingredient is known and
 *      what it does, without inventing an evaluation that was never written.
 *
 * Sources:
 *   - CosIng (European Commission, DG GROW): INCI names, functions and the
 *     Annex II–VI references published in the `restriction` column.
 *   - Open Food Facts additives taxonomy (ODbL-1.0): E numbers, names,
 *     additive classes and the Arabic names the community has contributed.
 *
 * The generated files are committed. Re-run after refreshing either source:
 *   npx tsx scripts/build-kb-index.ts
 */

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const GENERATED = resolve(root, 'src/database/generated');

const COSING_CSV = resolve(root, 'data/raw/cosing.csv');
const ADDITIVES_JSON = resolve(root, 'data/raw/off-additives.json');
const FOOD_INGREDIENTS_JSON = resolve(root, 'data/raw/off-ingredients.json');

/** Ordered status vocabulary. The integer written to disk is the index here. */
const STATUSES = [
  'unlisted',
  'listed',
  'restricted',
  'prohibited',
  'not_authorised',
  'conditional',
] as const;

type Status = (typeof STATUSES)[number];

/**
 * CosIng function vocabulary translated once, at build time. The client only
 * receives indices, which keeps the bundled index small.
 */
const FUNCTIONS: Record<string, string> = {
  'SKIN CONDITIONING': 'تحسين ملمس البشرة',
  'HAIR CONDITIONING': 'تحسين ملمس الشعر',
  'SKIN CONDITIONING - EMOLLIENT': 'ملطّف للبشرة',
  'SKIN CONDITIONING - HUMECTANT': 'ترطيب البشرة',
  'SKIN CONDITIONING - MISCELLANEOUS': 'عناية بالبشرة',
  'SKIN CONDITIONING - OCCLUSIVE': 'حاجز مرطب',
  ANTIOXIDANT: 'مضاد أكسدة',
  'SKIN PROTECTING': 'حماية البشرة',
  'SURFACTANT - CLEANSING': 'منظّف',
  'SURFACTANT - EMULSIFYING': 'مستحلب',
  'SURFACTANT - FOAM BOOSTING': 'تعزيز الرغوة',
  'SURFACTANT - HYDROTROPE': 'مساعد ذوبان',
  'SURFACTANT - SOLUBILIZING': 'إذابة',
  'SURFACTANT - DISPERSING': 'تشتيت',
  SURFACTANT: 'خافض توتر سطحي',
  PERFUMING: 'تعطير',
  FRAGRANCE: 'عطر',
  HUMECTANT: 'مرطّب جاذب للماء',
  'VISCOSITY CONTROLLING': 'ضبط اللزوجة',
  CLEANSING: 'تنظيف',
  'FILM FORMING': 'تكوين غشاء',
  ANTIMICROBIAL: 'مضاد ميكروبات',
  ANTISTATIC: 'مضاد كهرباء ساكنة',
  'EMULSION STABILISING': 'تثبيت المستحلب',
  SOLVENT: 'مذيب',
  ASTRINGENT: 'قابض',
  BINDING: 'رابط',
  'HAIR DYEING': 'صبغ الشعر',
  ABRASIVE: 'مادة ساحجة',
  'ANTI-SEBUM': 'مضاد إفراز الدهن',
  BLEACHING: 'تبييض',
  COLORANT: 'ملوّن',
  TONIC: 'منشّط',
  'NOT REPORTED': 'وظيفة غير مذكورة',
  'ORAL CARE': 'عناية بالفم',
  'HAIR FIXING': 'تثبيت الشعر',
  OPACIFYING: 'تعكير',
  DEODORANT: 'مضاد رائحة',
  PRESERVATIVE: 'مادة حافظة',
  BUFFERING: 'منظّم حموضة',
  'NAIL CONDITIONING': 'عناية بالأظافر',
  BULKING: 'مادة مالئة',
  FOAMING: 'تكوين رغوة',
  FLAVOURING: 'منكّه',
  CHELATING: 'رابط معادن',
  ABSORBENT: 'ماصّ',
  'UV ABSORBER': 'ممتص أشعة UV',
  'UV FILTER': 'مرشح UV',
  PLASTICISER: 'ملدّن',
  'LIGHT STABILIZER': 'مثبّت ضد الضوء',
  EXFOLIATING: 'تقشير',
  'ANTI-SEBORRHEIC': 'مضاد التهاب دهني',
  ANTICAKING: 'مضاد تكتّل',
  SOOTHING: 'ملطّف',
  'HAIR WAVING OR STRAIGHTENING': 'تمويج أو فرد الشعر',
  ANTIPLAQUE: 'مضاد الجير',
  REDUCING: 'مختزل',
  MOISTURISING: 'ترطيب',
  ANTIFOAMING: 'مضاد رغوة',
  'SLIP MODIFIER': 'تحسين الانزلاق',
  'DISPERSING NON-SURFACTANT': 'تشتيت',
  DEPILATORY: 'إزالة الشعر',
  REFRESHING: 'إنعاش',
  'SURFACE MODIFIER': 'تعديل السطح',
  DENATURANT: 'مضاد تخمّر',
  SMOOTHING: 'تنعيم',
  ANTIPERSPIRANT: 'مضاد تعرق',
  OXIDISING: 'مؤكسد',
  'EYELASH CONDITIONING': 'عناية بالرموش',
  ANTICORROSIVE: 'مضاد تآكل',
  'pH ADJUSTERS': 'ضبط الحموضة',
  'GEL FORMING': 'تكوين هلام',
  'NAIL SCULPTING': 'تجميل الأظافر',
  REFATTING: 'إعادة دهنية',
  TANNING: 'تسمير',
  KERATOLYTIC: 'مقشّر لل keratin',
  ADHESIVE: 'مادة لاصقة',
  PROPELLANT: 'دافع',
  LYTIC: 'محلّل',
  DETANGLING: 'فك التشابك',
  PEARLESCENT: 'لؤلؤي',
  EPILATING: 'إزالة الشعر',
};

/** Open Food Facts additive class keys translated once. */
const ADDITIVE_CLASSES: Record<string, string> = {
  'en:colour': 'ملوّن',
  'en:preservative': 'مادة حافظة',
  'en:antioxidant': 'مضاد أكسدة',
  'en:emulsifier': 'مستحلب',
  'en:stabiliser': 'مثبّت',
  'en:thickener': 'مثخّن',
  'en:sequestrant': 'رابط معادن',
  'en:humectant': 'مرطّب',
  'en:carrier': 'حامل',
  'en:sweetener': 'محلٍّ',
  'en:propellent-gas': 'غاز دافع',
  'en:coagulant': 'مخثّر',
  'en:flavour-enhancer': 'معزز نكهة',
  'en:acidity-regulator': 'منظّم حموضة',
  'en:anti-caking-agent': 'مضاد تكتّل',
  'en:foaming-agent': 'عامل رغوة',
  'en:gelling-agent': 'عامل هلام',
  'en:glazing-agent': 'عامل لمعان',
  'en:raising-agent': 'عامل رفع',
  'en:bulking-agent': 'مادة مالئة',
  'en:colour-retention-agent': 'حافظ اللون',
  'en:flour-treatment-agent': 'معالج دقيق',
  'en:firming-agent': 'عامل تماسك',
  'en:emulsifying-salt': 'ملح مستحلب',
  'en:packaging-gas': 'غاز تغليف',
  'en:stabilizer': 'مثبّت',
  'en:thickening-agent': 'مثخّن',
  // Labels derived from the E-number series, used when the taxonomy is silent.
  'series:starch': 'نشا معدّل أو مثخّن',
  'series:solvent': 'مذيب أو حامل',
  'series:enzyme': 'إنزيم',
  'series:misc': 'وظيفة تقنية متنوعة',
};

/**
 * Fallback function from the E-number series. This is a classification, not a
 * safety statement: it only says what the additive is normally used for.
 */
function eSeriesLabel(eNumber: string): string | null {
  const value = Number(eNumber.replace(/\D/g, ''));
  if (!Number.isFinite(value)) return null;

  if (value >= 1400 && value <= 1459) return 'نشا معدّل أو مثخّن';
  if (value >= 1500) return 'مذيب أو حامل';
  if (value >= 1100) return 'إنزيم';
  if (value >= 1000) return 'وظيفة تقنية متنوعة';

  const series = Math.floor(value / 100);
  if (series === 1) return 'ملوّن';
  if (series === 2) return 'مادة حافظة';
  if (series === 3) return 'مضاد أكسدة';
  if (series === 4) return 'مثخّن أو مستحلب';
  if (series === 5) return 'منظّم حموضة أو مضاد تكتّل';
  if (series === 6) return 'معزز نكهة';
  if (series === 9) return 'عامل لمعان أو محلٍّ';
  return null;
}

function normalizeEKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function eLabel(eNumber: string): string {
  return `E ${eNumber.toUpperCase()}`;
}

function translateFunctionList(raw: string): number[] {
  const codes = new Set<number>();
  const labels = Object.keys(FUNCTIONS);
  for (const part of raw.split(';')) {
    const key = part.trim().toUpperCase();
    if (!key) continue;
    const index = labels.indexOf(key);
    if (index >= 0) codes.add(index);
  }
  return [...codes].sort((a, b) => a - b);
}

const ANNEX_PATTERN = /\b(II|III|IV|V|VI)\s*\/\s*(\d+)/g;
const ANNEX_PRIORITY: Record<string, number> = { II: 5, III: 4, V: 3, VI: 3, IV: 3 };

interface ParsedRestriction {
  statusIndex: number;
  primary: string;
  secondary: string;
}

function parseRestriction(raw: string): ParsedRestriction {
  const text = raw ?? '';
  const codes: Array<{ annex: string; entry: string }> = [];
  for (const match of text.matchAll(ANNEX_PATTERN)) {
    codes.push({ annex: match[1], entry: match[2] });
  }

  if (codes.length > 0) {
    const sorted = [...codes].sort(
      (a, b) => (ANNEX_PRIORITY[b.annex] ?? 0) - (ANNEX_PRIORITY[a.annex] ?? 0),
    );
    const top = sorted[0];
    const status = top.annex === 'II' ? 'prohibited' : top.annex === 'III' ? 'restricted' : 'listed';
    return {
      statusIndex: STATUSES.indexOf(status),
      primary: `${top.annex}/${top.entry}`,
      secondary: sorted[1] ? `${sorted[1].annex}/${sorted[1].entry}` : '',
    };
  }

  if (/NOT an authorised preservative|Not authorised and not listed in Annex V/i.test(text)) {
    return { statusIndex: STATUSES.indexOf('not_authorised'), primary: '', secondary: '' };
  }

  if (/Please consider whether .*Annex II/i.test(text)) {
    return { statusIndex: STATUSES.indexOf('conditional'), primary: '', secondary: '' };
  }

  return { statusIndex: STATUSES.indexOf('unlisted'), primary: '', secondary: '' };
}

/**
 * Names that appear on Arabic labels but not in CosIng. Each maps to one INCI
 * name; ambiguous Arabic words are deliberately left out rather than guessed.
 */
const ARABIC_INCI_ALIASES: Array<[string, string]> = [
  ['ماء', 'Aqua'],
  ['مياه', 'Aqua'],
  ['عطر', 'Parfum'],
  ['جليسرين', 'Glycerin'],
  ['غليسرين', 'Glycerin'],
  ['صوديوم لوريل سلفات', 'Sodium Laureth Sulfate'],
  ['حمض الستريك', 'Citric Acid'],
  ['حامض الستريك', 'Citric Acid'],
  ['فينوكسي إيثانول', 'Phenoxyethanol'],
  ['ثاني أكسيد التيتانيوم', 'Titanium Dioxide'],
  ['أكسيد الزنك', 'Zinc Oxide'],
  ['حمض الساليسيليك', 'Salicylic Acid'],
  ['ريتينول', 'Retinol'],
  ['نياسيناميد', 'Niacinamide'],
  ['بانتينول', 'Panthenol'],
  ['توكوفيرول', 'Tocopherol'],
  ['ديميثيكون', 'Dimethicone'],
  ['كربومير', 'Carbomer'],
  ['صمغ الزانثان', 'Xanthan Gum'],
  ['كلوريد الصوديوم', 'Sodium Chloride'],
  ['بروبيلين غليكول', 'Propylene Glycol'],
  ['بوتيلين غليكول', 'Butylene Glycol'],
  ['كحول سيتيل', 'Cetyl Alcohol'],
  ['حمض الستيريك', 'Stearic Acid'],
  ['إيثيل هيكسيل غليسرين', 'Ethylhexylglycerin'],
  ['ميثيل بارابين', 'Methylparaben'],
  ['بروبيل بارابين', 'Propylparaben'],
  ['زيت الزيتون', 'Olea Europaea Fruit Oil'],
  ['زيت جوز الهند', 'Cocos Nucifera Oil'],
  ['زبدة الشيا', 'Butyrospermum Parkii Butter'],
  ['الألوفيرا', 'Aloe Barbadensis Leaf Juice'],
  ['بابونج', 'Chamomilla Recutita Flower Extract'],
  ['لافندر', 'Lavandula Angustifolia Oil'],
  ['ورد', 'Rosa Damascena Flower Oil'],
  ['عسل', 'Mel'],
  ['أفوكادو', 'Persea Gratissima Oil'],
  ['زيت اللوز', 'Prunus Amygdalus Dulcis Oil'],
  ['زبدة الكاكاو', 'Theobroma Cacao Seed Butter'],
  ['فيتامين E', 'Tocopherol'],
  ['فيتامين هـ', 'Tocopherol'],
  ['صوديوم هيالورونات', 'Sodium Hyaluronate'],
  ['حمض الهيالورونيك', 'Hyaluronic Acid'],
  ['سيراميد', 'Ceramide NP'],
  ['سكوالان', 'Squalane'],
  ['بانثينول', 'Panthenol'],
];

interface CosIngEntry {
  key: string;
  name: string;
  functions: number[];
  status: number;
  annex: string;
  secondary: string;
  raw: string;
}

function buildCosIng() {
  const csv = readFileSync(COSING_CSV, 'utf8');
  const rows = parse(csv, { columns: true, skip_empty_lines: true }) as Array<
    Record<string, string>
  >;

  const byName = new Map<string, CosIngEntry>();
  for (const row of rows) {
    const name = (row.inci_name ?? '').trim();
    if (!name) continue;
    const key = normalizeText(name);
    if (!key) continue;

    const parsed = parseRestriction(row.restriction ?? '');
    const functions = translateFunctionList(row.function ?? '');
    const existing = byName.get(key);

    if (!existing) {
      byName.set(key, {
        key,
        name: name.toUpperCase(),
        functions,
        status: parsed.statusIndex,
        annex: parsed.primary,
        secondary: parsed.secondary,
        raw: row.restriction ?? '',
      });
      continue;
    }

    // Duplicate names: keep the stricter status and merge functions.
    if (parsed.statusIndex > existing.status) {
      existing.status = parsed.statusIndex;
      existing.annex = parsed.primary;
      existing.secondary = parsed.secondary;
      existing.raw = row.restriction ?? '';
    }
    existing.functions = [...new Set([...existing.functions, ...functions])].sort((a, b) => a - b);
  }

  // Arabic aliases are additional lookup keys that point at an existing entry.
  const aliases: Array<[string, string]> = [];
  for (const [arabic, inci] of ARABIC_INCI_ALIASES) {
    const target = byName.get(normalizeText(inci));
    if (target) aliases.push([normalizeText(arabic), target.key]);
  }

  const entries = [...byName.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((entry) => [
      entry.key,
      entry.name,
      entry.functions,
      entry.status,
      entry.annex,
      entry.secondary,
    ]);

  return {
    file: {
      schema: 1,
      source: 'CosIng',
      source_url: 'https://ec.europa.eu/growth/tools-databases/cosing/',
      license: 'European Commission reuse decision 2011/833/EU',
      generated_at: new Date().toISOString(),
      functions: Object.values(FUNCTIONS),
      statuses: STATUSES,
      aliases,
      count: entries.length,
      entries,
    },
    unique: entries.length,
  };
}

function buildFoodIngredients() {
  const taxonomy = JSON.parse(readFileSync(FOOD_INGREDIENTS_JSON, 'utf8')) as Record<
    string,
    { name?: Record<string, string>; vegan?: { en?: string }; vegetarian?: { en?: string } }
  >;

  const flag = (value: string | undefined): number => {
    if (value === 'yes') return 1;
    if (value === 'no') return 2;
    if (value === 'maybe') return 3;
    return 0;
  };

  const byName = new Map<
    string,
    { key: string; en: string; ar: string; vegan: number; vegetarian: number }
  >();

  for (const [key, entry] of Object.entries(taxonomy)) {
    const en = entry.name?.en?.trim() ?? '';
    const ar = entry.name?.ar?.trim() ?? '';
    if (!en && !ar) continue;
    const normalized = normalizeText(en || ar);
    if (normalized.length < 2) continue;

    const candidate = {
      key,
      en,
      ar,
      vegan: flag(entry.vegan?.en),
      vegetarian: flag(entry.vegetarian?.en),
    };
    const existing = byName.get(normalized);
    if (!existing) {
      byName.set(normalized, candidate);
      continue;
    }
    // Prefer an English canonical key and an entry that carries an Arabic name.
    const betterKey = existing.key.startsWith('en:') && !key.startsWith('en:');
    const betterArabic = !existing.ar && Boolean(ar);
    if (!betterKey && betterArabic) byName.set(normalized, candidate);
  }

  const entries = [...byName.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((entry) => [entry.key, entry.en, entry.ar, entry.vegan, entry.vegetarian]);

  return {
    file: {
      schema: 1,
      source: 'Open Food Facts ingredients taxonomy',
      source_url: 'https://static.openfoodfacts.org/data/taxonomies/ingredients.json',
      license: 'ODbL-1.0',
      generated_at: new Date().toISOString(),
      count: entries.length,
      entries,
    },
    unique: entries.length,
  };
}

function buildAdditives() {
  const taxonomy = JSON.parse(readFileSync(ADDITIVES_JSON, 'utf8')) as {
    additives?: Record<string, Record<string, any>>;
  };
  const source = taxonomy.additives ?? (taxonomy as Record<string, Record<string, any>>);
  const classKeys = Object.keys(ADDITIVE_CLASSES);

  const RISK: Record<string, number> = { 'en:no': 0, 'en:moderate': 1, 'en:high': 2 };
  const FLAG: Record<string, number> = { yes: 1, no: 2, maybe: 3 };

  const byKey = new Map<
    string,
    {
      key: string;
      label: string;
      nameEn: string;
      nameAr: string;
      classes: number[];
      adi: number | null;
      risk: number | null;
      aboveAdi: number;
      vegan: number;
      vegetarian: number;
    }
  >();

  for (const [taxonomyKey, value] of Object.entries(source)) {
    const key = taxonomyKey.replace(/^[a-z]{2}:/, '');
    if (!/^e\d{3,4}[a-z]*$/i.test(key)) continue;

    // The taxonomy key keeps sub-variants (e470aii) that `e_number` truncates.
    const eNumber = key.slice(1);
    const nameEn = (value.name?.en as string | undefined) ?? key.toUpperCase();
    const arabic = (value.name?.ar as string | undefined) ?? '';
    const nameAr = /[\u0600-\u06FF]/.test(arabic)
      ? arabic.replace(/^E\s?\d{3}[a-z]*\s*[-–—]\s*/i, '').trim()
      : '';

    const classes = new Set<number>();
    for (const list of Object.values(value.additives_classes ?? {})) {
      for (const raw of String(list ?? '').split(',')) {
        const index = classKeys.indexOf(raw.trim());
        if (index >= 0) classes.add(index);
      }
    }
    // The E series is a standard INS classification, so it is added even when
    // the taxonomy already lists a class: the two together are more complete.
    const series = eSeriesLabel(eNumber);
    if (series) {
      const index = Object.values(ADDITIVE_CLASSES).indexOf(series);
      if (index >= 0) classes.add(index);
    }

    const adiRaw = value.efsa_evaluation_adi?.en;
    const adi = adiRaw !== undefined && adiRaw !== '' && Number.isFinite(Number(adiRaw))
      ? Number(adiRaw)
      : null;
    const risk = RISK[value.efsa_evaluation_overexposure_risk?.en] ?? null;
    const aboveAdi = value.efsa_evaluation_exposure_95th_greater_than_adi ? 1 : 0;
    const vegan = FLAG[value.vegan?.en] ?? 0;
    const vegetarian = FLAG[value.vegetarian?.en] ?? 0;

    const previous = byKey.get(key);
    if (previous) {
      previous.classes = [...new Set([...previous.classes, ...classes])].sort((a, b) => a - b);
      if (!previous.nameAr && nameAr) previous.nameAr = nameAr;
      if (previous.adi === null && adi !== null) previous.adi = adi;
      if (risk !== null) previous.risk = Math.max(previous.risk ?? 0, risk);
      previous.aboveAdi = Math.max(previous.aboveAdi, aboveAdi);
      if (!previous.vegan) previous.vegan = vegan;
      if (!previous.vegetarian) previous.vegetarian = vegetarian;
      continue;
    }

    byKey.set(key, {
      key,
      label: eLabel(eNumber),
      nameEn: nameEn.replace(new RegExp(`^E\\s?${eNumber}\\s*[-–—]\\s*`, 'i'), '').trim(),
      nameAr,
      classes: [...classes].sort((a, b) => a - b),
      adi,
      risk,
      aboveAdi,
      vegan,
      vegetarian,
    });
  }

  const entries = [...byKey.values()]
    .sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true }))
    .map((entry) => [
      entry.key,
      entry.label,
      entry.nameEn,
      entry.nameAr,
      entry.classes,
      entry.adi,
      entry.risk,
      entry.aboveAdi,
      entry.vegan,
      entry.vegetarian,
    ]);

  return {
    file: {
      schema: 1,
      source: 'Open Food Facts additives taxonomy',
      source_url: 'https://static.openfoodfacts.org/data/taxonomies/additives.json',
      license: 'ODbL-1.0',
      generated_at: new Date().toISOString(),
      classes: Object.values(ADDITIVE_CLASSES),
      count: entries.length,
      entries,
    },
    unique: entries.length,
  };
}

function writeJson(path: string, value: unknown) {
  writeFileSync(path, `${JSON.stringify(value)}\n`, 'utf8');
}

mkdirSync(GENERATED, { recursive: true });

const cosmetics = buildCosIng();
const additives = buildAdditives();
const foodIngredients = buildFoodIngredients();

writeJson(resolve(GENERATED, 'ingredients-index.json'), cosmetics.file);
writeJson(resolve(GENERATED, 'additives-index.json'), additives.file);
writeJson(resolve(GENERATED, 'food-ingredients-index.json'), foodIngredients.file);

const checksumOf = (value: unknown) =>
  `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`;

const manifest = {
  schema: 1,
  generated_at: new Date().toISOString(),
  ingredients: {
    count: cosmetics.unique,
    source: cosmetics.file.source,
    checksum: checksumOf(cosmetics.file),
  },
  additives: {
    count: additives.unique,
    source: additives.file.source,
    checksum: checksumOf(additives.file),
  },
  foodIngredients: {
    count: foodIngredients.unique,
    source: foodIngredients.file.source,
    checksum: checksumOf(foodIngredients.file),
  },
};
writeJson(resolve(GENERATED, 'index-manifest.json'), manifest);

console.log('✓ فهرس قاعدة المعرفة');
console.log(`  المكونات التجميلية: ${cosmetics.unique}`);
console.log(`  الإضافات الغذائية: ${additives.unique}`);
console.log(`  المكونات الغذائية: ${foodIngredients.unique}`);
