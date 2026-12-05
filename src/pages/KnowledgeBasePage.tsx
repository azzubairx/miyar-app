import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookIcon, ExternalIcon, SearchIcon } from '../components/Icons';
import { Badge, EmptyState, ExternalLink, SectionHeading } from '../components/ui';
import { cosmeticIngredients, foodAdditives, getReferences, meta } from '../database';
import { loadCoverageIndexes } from '../database/coverage-load';
import type { AdditiveIndexEntry, CoverageIndexes } from '../database/coverage';
import { foodCoverageReference } from '../database/food-coverage';
import { normalizeText, canonicalENumber } from '../lib/normalize';
import { isAppShell, useShellMode } from '../lib/shell';
import { arabicQuantity } from '../lib/arabic-count';
import type {
  CosmeticIngredient,
  CoverageReference,
  FoodAdditive,
  KnowledgeEntry,
  Limit,
} from '../types';

type Tab = 'all' | 'food' | 'cosmetics';

// Short, real queries a first-time user can tap without knowing an E number or
// an INCI name. Each one lands on a curated card, not on an empty screen.
const QUICK_QUERIES: Array<{ label: string; query: string }> = [
  { label: 'E 102', query: 'E 102' },
  { label: 'E 621', query: 'E 621' },
  { label: 'أسبارتام', query: 'أسبارتام' },
  { label: 'E 330', query: 'E 330' },
  { label: 'ريتينول', query: 'ريتينول' },
  { label: 'ميثيل بارابين', query: 'ميثيل بارابين' },
  { label: 'ليمونين', query: 'ليمونين' },
  { label: 'ثاني أكسيد التيتانيوم', query: 'ثاني أكسيد التيتانيوم' },
];

const CARD_COUNT = {
  one: 'بطاقة واحدة',
  two: 'بطاقتان',
  few: 'بطاقات',
  many: 'بطاقة',
};

const CONFIDENCE_LABELS: Record<string, string> = {
  official_regulation: 'تنظيم رسمي',
  official_scientific_opinion: 'رأي علمي رسمي',
  scientific_assessment: 'تقييم علمي',
  secondary_reference: 'مرجع ثانوي',
  unverified: 'غير متحقق',
};

const STATUS_LABELS: Record<string, string> = {
  authorised: 'مسموح',
  prohibited: 'محظور',
  restricted: 'مقيد',
  permitted_preservative: 'مادة حافظة مسموحة',
  permitted_uv_filter: 'مرشح UV مسموح',
  labelling_required: 'وسم إلزامي',
  conditional: 'مشروط',
  not_listed: 'غير مدرج',
};

const LIMIT_LABELS: Record<string, string> = {
  adi: 'مدخول يومي مقبول',
  max_concentration: 'حد أقصى للتركيز',
  labelling_threshold: 'حد وسم',
};

function statusTone(status: string): 'clay' | 'amber' | 'green' | 'ink' | 'neutral' {
  if (status === 'prohibited') return 'clay';
  if (status === 'restricted' || status === 'conditional') return 'amber';
  if (status === 'labelling_required') return 'ink';
  if (status === 'authorised' || status.startsWith('permitted')) return 'green';
  return 'neutral';
}

function LimitView({ limit }: { limit: Limit }) {
  return (
    <div className="kb-limit">
      <div className="kb-limit-head">
        <strong>{LIMIT_LABELS[limit.kind] ?? limit.kind}</strong>
        {limit.value === null ? (
          <span>غير محدد رقميًا</span>
        ) : (
          <span dir="ltr">{`${limit.value} ${limit.unit}`}</span>
        )}
      </div>
      {limit.basis_ar && <p>{limit.basis_ar}</p>}
      {limit.conditions_ar && <p>{limit.conditions_ar}</p>}
      {limit.product_types && limit.product_types.length > 0 && (
        <p className="kb-muted">الفئات: {limit.product_types.join('، ')}</p>
      )}
      <div className="kb-refs">
        {getReferences(limit.reference_ids).map((reference) => (
          <ExternalLink key={reference.id} href={reference.url}>
            {reference.document_number}
          </ExternalLink>
        ))}
      </div>
    </div>
  );
}

function EntryCard({ entry }: { entry: KnowledgeEntry }) {
  const isFood = entry.kind === 'food_additive';
  const food = isFood ? (entry as FoodAdditive) : null;
  const cosmetic = !isFood ? (entry as CosmeticIngredient) : null;
  const primaryStatus = entry.regulatory_status[0];

  return (
    <details className="kb-card">
      <summary>
        <div className="kb-card-main">
          <div className="kb-card-title">
            {food && <span className="kb-code">{food.e_number}</span>}
            {cosmetic && <span className="kb-code">{cosmetic.inci_name}</span>}
            <h3>{entry.name_ar}</h3>
            <span className="kb-en" dir="ltr">
              {entry.name_en}
            </span>
          </div>
          <div className="kb-card-meta">
            <Badge tone={statusTone(primaryStatus?.status ?? '')}>
              {STATUS_LABELS[primaryStatus?.status ?? ''] ?? primaryStatus?.status ?? 'غير محدد'}
            </Badge>
            <span className="kb-category">{entry.category_ar}</span>
            <span className="kb-confidence">{CONFIDENCE_LABELS[entry.confidence] ?? entry.confidence}</span>
          </div>
        </div>
        <span className="kb-toggle" aria-hidden="true">
          +
        </span>
      </summary>

      <div className="kb-body">
        <div className="kb-facts">
          <div>
            <span>الوظيفة</span>
            <strong>{entry.functions_ar.join('، ')}</strong>
          </div>
          {food && (
            <div>
              <span>رقم E</span>
              <strong>{food.e_number}</strong>
            </div>
          )}
          {cosmetic && (
            <>
              <div>
                <span>CAS</span>
                <strong dir="ltr">{cosmetic.cas_number ?? 'غير متوفر'}</strong>
              </div>
              <div>
                <span>EC</span>
                <strong dir="ltr">{cosmetic.ec_number ?? 'غير متوفر'}</strong>
              </div>
            </>
          )}
          <div>
            <span>آخر مراجعة</span>
            <strong>{entry.last_reviewed}</strong>
          </div>
        </div>

        <div className="kb-block">
          <h4>الحالة التنظيمية</h4>
          {entry.regulatory_status.map((status, index) => (
            <div className="kb-status" key={`${status.framework}-${status.annex ?? ''}-${status.entry ?? index}`}>
              <div className="kb-status-head">
                <Badge tone={statusTone(status.status)}>{STATUS_LABELS[status.status] ?? status.status}</Badge>
                <span>
                  {status.framework} · {status.instrument}
                  {status.annex ? ` · الملحق ${status.annex}` : ''}
                  {status.entry ? ` · البند ${status.entry}` : ''}
                </span>
              </div>
              <p>{status.conditions_ar}</p>
              <div className="kb-refs">
                {getReferences(status.reference_ids).map((reference) => (
                  <ExternalLink key={reference.id} href={reference.url}>
                    {reference.document_number}
                  </ExternalLink>
                ))}
              </div>
            </div>
          ))}
        </div>

        {entry.limits.length > 0 && (
          <div className="kb-block">
            <h4>الحدود والقيم المرجعية</h4>
            {entry.limits.map((limit, index) => (
              <LimitView limit={limit} key={`${limit.kind}-${index}`} />
            ))}
          </div>
        )}

        {entry.scientific_assessment.length > 0 && (
          <div className="kb-block">
            <h4>التقييم العلمي</h4>
            {entry.scientific_assessment.map((assessment) => (
              <div className="kb-assessment" key={assessment.opinion_number}>
                <div className="kb-assessment-head">
                  <strong>{assessment.opinion_number}</strong>
                  <span>اعتُمد في {assessment.adopted}</span>
                </div>
                <h5>{assessment.title_ar}</h5>
                <p>{assessment.summary_ar}</p>
                {assessment.conditions_ar && <p className="kb-muted">{assessment.conditions_ar}</p>}
                <div className="kb-refs">
                  {getReferences(assessment.reference_ids).map((reference) => (
                    <ExternalLink key={reference.id} href={reference.url}>
                      {reference.document_number}
                    </ExternalLink>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="kb-block">
          <h4>ملاحظات المنصة</h4>
          <p>{entry.notes_ar}</p>
          <p className="kb-muted">
            حالة التحقق: {entry.verification_status === 'verified' ? 'متحقق' : entry.verification_status === 'partial' ? 'جزئي' : 'قيد الانتظار'}
          </p>
        </div>
      </div>
    </details>
  );
}

function CoverageCard({ reference }: { reference: CoverageReference }) {
  const additive = reference as Partial<AdditiveIndexEntry>;
  const alerting =
    additive.above_adi === true || additive.overexposure === 'high';
  const tone =
    reference.status === 'prohibited'
      ? 'clay'
      : reference.status === 'restricted' ||
          reference.status === 'conditional' ||
          reference.status === 'not_authorised' ||
          alerting
        ? 'amber'
        : 'neutral';

  return (
    <details className="kb-card">
      <summary>
        <div className="kb-card-main">
          <div className="kb-card-title">
            {reference.label && <span className="kb-code">{reference.label}</span>}
            <h3>{reference.name}</h3>
            {additive.name_en && (
              <span className="kb-en" dir="ltr">
                {additive.name_en}
              </span>
            )}
          </div>
          <div className="kb-card-meta">
            <Badge tone={tone}>{reference.status_label_ar}</Badge>
            {reference.annex && <span className="kb-category">الملحق {reference.annex}</span>}
          </div>
        </div>
        <span className="kb-toggle" aria-hidden="true">
          +
        </span>
      </summary>

      <div className="kb-body">
        <div className="kb-facts">
          <div>
            <span>الوظيفة</span>
            <strong>{reference.functions_ar.join('، ') || 'غير محددة في الفهرس'}</strong>
          </div>
          {typeof additive.adi === 'number' && (
            <div>
              <span>المدخول اليومي المقبول</span>
              <strong>{additive.adi} ملغم/كغم من وزن الجسم يوميًا</strong>
            </div>
          )}
        </div>
        <div className="kb-block">
          <h4>ما يقوله الفهرس</h4>
          <p>{reference.note_ar}</p>
          <p className="kb-muted">
            بيانات تعريفية من فهرس التغطية. الاسم والفئة والملحق أو رقم E فقط، وليست بطاقة منسّقة
            ولا حكمًا تنظيميًا.
          </p>
        </div>
      </div>
    </details>
  );
}

export default function KnowledgeBasePage() {
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const [query, setQuery] = useState(initialQuery);
  const [tab, setTab] = useState<Tab>('all');
  const [category, setCategory] = useState('all');
  const shell = useShellMode();
  const inApp = isAppShell(shell);

  const allEntries = useMemo<KnowledgeEntry[]>(
    () => [...foodAdditives, ...cosmeticIngredients],
    [],
  );

  const categories = useMemo(() => {
    const relevant =
      tab === 'food' ? foodAdditives : tab === 'cosmetics' ? cosmeticIngredients : allEntries;
    return [...new Set(relevant.map((entry) => entry.category_ar))].sort((a, b) => a.localeCompare(b, 'ar'));
  }, [tab, allEntries]);

  const results = useMemo(() => {
    const normalized = normalizeText(query);
    return allEntries.filter((entry) => {
      if (tab === 'food' && entry.kind !== 'food_additive') return false;
      if (tab === 'cosmetics' && entry.kind !== 'cosmetic_ingredient') return false;
      if (category !== 'all' && entry.category_ar !== category) return false;
      if (!normalized) return true;
      const haystack = normalizeText(
        [
          entry.name_ar,
          entry.name_en,
          entry.category_ar,
          entry.notes_ar,
          entry.functions_ar.join(' '),
          ...entry.synonyms_ar,
          ...entry.synonyms_en,
          ...(entry.kind === 'food_additive' ? [entry.e_number] : [entry.inci_name]),
        ].join(' '),
      );
      return haystack.includes(normalized);
    });
  }, [allEntries, tab, category, query]);

  const [coverage, setCoverage] = useState<CoverageIndexes | null>(null);

  useEffect(() => {
    let alive = true;
    loadCoverageIndexes()
      .then((value) => {
        if (alive) setCoverage(value);
      })
      .catch(() => {
        // The curated knowledge base stays usable if the index fails to load.
      });
    return () => {
      alive = false;
    };
  }, []);

  const coverageResults = useMemo<CoverageReference[]>(() => {
    const normalized = normalizeText(query);
    if (!coverage || normalized.length < 2) return [];

    // A curated card wins. Repeating the same substance from the index would
    // suggest two different records and two different levels of confidence.
    const curatedAdditives = new Set(
      foodAdditives.map((entry) => canonicalENumber(entry.e_number)),
    );
    const curatedCosmetics = new Set(
      cosmeticIngredients.map((entry) => normalizeText(entry.inci_name)),
    );

    const out: CoverageReference[] = [];
    const seen = new Set<string>();
    const push = (reference: CoverageReference, key: string) => {
      if (out.length >= 24 || seen.has(key)) return;
      seen.add(key);
      out.push(reference);
    };

    if (tab !== 'cosmetics' && coverage.additives) {
      for (const entry of coverage.additives.byKey.values()) {
        if (out.length >= 24) break;
        if (curatedAdditives.has(entry.key)) continue;
        const haystack = normalizeText(
          [entry.label, entry.name, entry.name_en, entry.key, ...entry.classes_ar].join(' '),
        );
        if (haystack.includes(normalized)) push(entry, `additive:${entry.key}`);
      }
    }

    if (tab !== 'food' && coverage.ingredients) {
      const ingredientIndex = coverage.ingredients;
      const aliasKey = ingredientIndex.aliases.get(normalized);
      if (aliasKey) {
        const aliasHit = ingredientIndex.byKey.get(aliasKey);
        if (aliasHit && !curatedCosmetics.has(normalizeText(aliasHit.name))) {
          push(aliasHit, `ingredient:${aliasHit.key}`);
        }
      }
      const first = normalized.split(' ')[0] ?? '';
      const bucket = ingredientIndex.byToken.get(first) ?? [];
      for (const entry of bucket) {
        if (out.length >= 24) break;
        if (curatedCosmetics.has(normalizeText(entry.name))) continue;
        if (normalizeText(entry.name).includes(normalized)) {
          push(entry, `ingredient:${entry.key}`);
        }
      }
    }

    if (tab !== 'cosmetics' && coverage.foodIngredients) {
      for (const entry of coverage.foodIngredients.byName.values()) {
        if (out.length >= 24) break;
        const haystack = normalizeText([entry.name_en, entry.name_ar, entry.key].join(' '));
        if (haystack.includes(normalized)) {
          push(foodCoverageReference(entry), `food:${entry.key}`);
        }
      }
    }

    return out;
  }, [coverage, query, tab]);

  // In the app shell the tab opens on a search field, not on 71 collapsed
  // cards. A wall of records is a website habit; the phone screen is for
  // looking one thing up.
  const browsing = inApp && !query.trim() && category === 'all';

  return (
    <div className="page">
      {!inApp && (
        <header className="page-intro">
          <div className="page-intro-icon">
            <BookIcon size={28} />
          </div>
          <div>
            <span className="mono-label">KNOWLEDGE BASE / {meta.version}</span>
            <h1>قاعدة المعرفة</h1>
            <p>
              بطاقات موثقة للمواد التي يعرفها المحرك. كل بطاقة تذكر الحالة التنظيمية والحدود
              والمراجع وملاحظات المنصة. ما ليس هنا لا نحكم عليه.
            </p>
          </div>
        </header>
      )}

      <div className="kb-toolbar">
        <div className="kb-search">
          <SearchIcon size={18} />
          <label className="sr-only" htmlFor="kb-query">
            البحث في قاعدة المعرفة
          </label>
          <input
            id="kb-query"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={
              inApp ? 'ابحث بالاسم أو رقم E أو اسم INCI…' : 'ابحث بالاسم، رقم E، INCI، أو الفئة…'
            }
          />
        </div>
        <div className="segmented kb-tabs" role="group" aria-label="تصفية حسب النوع">
          <button type="button" className={tab === 'all' ? 'is-selected' : ''} onClick={() => setTab('all')}>
            الكل
          </button>
          <button type="button" className={tab === 'food' ? 'is-selected' : ''} onClick={() => setTab('food')}>
            الغذاء
          </button>
          <button
            type="button"
            className={tab === 'cosmetics' ? 'is-selected' : ''}
            onClick={() => setTab('cosmetics')}
          >
            التجميل
          </button>
        </div>
        {!inApp && (
          <div className="kb-filter">
            <label htmlFor="kb-category">الفئة</label>
            <select
              id="kb-category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="all">كل الفئات</option>
              {categories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {!browsing && (
        <div className="kb-results-head">
          <span>
            {results.length === 0
              ? 'لا بطاقة موثقة'
              : arabicQuantity(results.length, CARD_COUNT)}
          </span>
          <span className="kb-muted">
            {meta.food_additives_count} إضافًا غذائيًا · {meta.cosmetic_ingredients_count} مكوّنًا تجميليًا
          </span>
        </div>
      )}

      {browsing ? (
        <section className="kb-browse">
          <p className="kb-browse-lead">
            ابحث بالاسم العربي أو الإنجليزي، أو برقم E، أو باسم INCI. تظهر البطاقة الموثقة إن وُجدت،
            وإلا عرضنا ما يعرفه الفهرس التعريفي دون حكم.
          </p>
          <div className="kb-browse-chips">
            {QUICK_QUERIES.map((item) => (
              <button
                type="button"
                className="kb-chip"
                key={item.query}
                onClick={() => setQuery(item.query)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <dl className="kb-browse-stats">
            <div>
              <dt>بطاقات موثقة</dt>
              <dd>
                {meta.food_additives_count + meta.cosmetic_ingredients_count}
              </dd>
            </div>
            <div>
              <dt>أسماء في الفهرس التعريفي</dt>
              <dd>
                {(
                  (meta.additive_index_count ?? 0) +
                  (meta.ingredient_index_count ?? 0) +
                  (meta.food_ingredient_index_count ?? 0)
                ).toLocaleString('en-US')}
              </dd>
            </div>
          </dl>
        </section>
      ) : results.length === 0 ? (
        coverage === null && query.trim().length >= 2 ? (
          <p className="kb-muted">جارٍ البحث في فهرس التغطية…</p>
        ) : coverageResults.length > 0 ? null : (
          <EmptyState title="لا توجد نتائج مطابقة">
            <p>
              جرّب اسمًا آخر أو رقم E أو اسم INCI. إذا لم تجد المادة، فهي خارج تغطية قاعدة المعرفة،
              ولا تصدر المنصة حكمًا عليها.
            </p>
          </EmptyState>
        )
      ) : (
        <div className="kb-list">
          {results.map((entry) => (
            <EntryCard entry={entry} key={entry.id} />
          ))}
        </div>
      )}

      {query.trim().length >= 2 && (coverageResults.length > 0 || results.length === 0) && (
        <section className={inApp ? 'kb-coverage kb-coverage-app' : 'kb-coverage'}>
          {inApp ? (
            <p className="kb-coverage-label">فهرس التغطية · تعريف فقط</p>
          ) : (
            <SectionHeading
              eyebrow="COVERAGE INDEX"
              title="نتائج من فهرس التغطية"
              lead="أسماء يعرفها الفهرس التعريفي دون بطاقة منسّقة. تُعرض للتعريف فقط، ولا تصدر المنصة عليها حكم سلامة."
            />
          )}
          {coverage === null ? (
            <p className="muted">جارٍ تحميل فهرس التغطية…</p>
          ) : coverageResults.length === 0 ? (
            <p className="muted">لا يظهر هذا الاسم في فهرس التغطية أيضًا.</p>
          ) : (
            <div className="kb-list">
              {coverageResults.map((reference, index) => (
                <CoverageCard
                  reference={reference}
                  key={`${reference.label ?? reference.name}-${index}`}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {!inApp && (
        <>
          <SectionHeading
            eyebrow="SCOPE"
            title="ما الذي تغطيه القاعدة؟"
            lead={meta.scope_ar}
          />
          <div className="kb-scope">
            <div>
              <h3>الغذاء</h3>
              <p>
                21 إضافًا غذائيًا يشمل الألوان الاصطناعية والمواد الحافظة ومضادات الأكسدة والمحليات
                والمثبتات ومعززات النكهة. الحدود المرجعية من EFSA حيث تتوفر، مع تمييز غياب القيمة
                الرقمية عن السلامة.
              </p>
            </div>
            <div>
              <h3>التجميل</h3>
              <p>
                50 مكوّنًا ذا أولوية يشمل مواد محظورة ومقيدة ومواد حافظة ومرشحات UV ومسببات حساسية
                عطرية. الحالة التنظيمية من ملاحق اللائحة 1223/2009، وآراء SCCS حيث تتوفر.
              </p>
            </div>
            <div>
              <h3>ما ليس هنا</h3>
              <p>
                ليست قائمة كاملة بكل مادة في الملاحق، ولا قاعدة تقييم للتركيبات الكاملة. غياب مادة لا
                يعني سلامتها، ووجودها لا يعني أن المنتج آمن.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
