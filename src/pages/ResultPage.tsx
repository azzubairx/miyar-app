import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowIcon, CheckIcon, InfoIcon, ScanIcon, ShieldIcon, AlertIcon } from '../components/Icons';
import { useApp } from '../context/AppContext';
import { quickVerdict, type VerdictTone } from '../lib/products/verdict';
import { loadLastRecord } from '../lib/products/storage';
import { EmptyState } from '../components/ui';
import { UNMATCHED_INGREDIENTS, arabicQuantity, type CountForms } from '../lib/arabic-count';

const PROHIBITED_MATERIALS: CountForms = {
  one: 'مادة واحدة محظورة في اللائحة',
  two: 'مادتان محظورتان في اللائحة',
  few: 'مواد محظورة في اللائحة',
  many: 'مادة محظورة في اللائحة',
};

const RESTRICTED_MATERIALS: CountForms = {
  one: 'مادة واحدة مقيّدة',
  two: 'مادتان مقيّدتان',
  few: 'مواد مقيّدة',
  many: 'مادة مقيّدة',
};

const LABELLED_MATERIALS: CountForms = {
  one: 'مادة واحدة تتطلب وسمًا',
  two: 'مادتان تتطلبان وسمًا',
  few: 'مواد تتطلب وسمًا',
  many: 'مادة تتطلب وسمًا',
};

const TONE_ICON: Record<VerdictTone, typeof CheckIcon> = {
  good: CheckIcon,
  attention: AlertIcon,
  danger: ShieldIcon,
  unknown: InfoIcon,
};

const TONE_LABEL: Record<VerdictTone, string> = {
  good: 'لا إشارات',
  attention: 'تحتاج انتباهًا',
  danger: 'إشارة تنظيمية',
  unknown: 'بيانات ناقصة',
};

export default function ResultPage() {
  const { result } = useApp();
  const record = useMemo(() => loadLastRecord(), []);
  const [imageFailed, setImageFailed] = useState(false);

  if (!result) {
    if (record) {
      return (
        <div className="page result-page">
          <div className="result-toolbar">
            <Link to="/" className="text-link">
              <ArrowIcon size={16} /> مسح منتج آخر
            </Link>
            <span className="muted">{new Date(record.fetchedAt).toLocaleDateString('ar-LY')}</span>
          </div>
          <section className="verdict-card verdict-unknown">
            <span className="verdict-icon" aria-hidden="true">
              <ShieldIcon size={28} />
            </span>
            <div>
              <span className="verdict-eyebrow">خارج النطاق</span>
              <h2>هذا المنتج لا يُقيَّم</h2>
              <p>
                مِعيار يقيّم الغذاء ومستحضرات التجميل فقط. هذا المنتج مصنّف «
                {record.kind === 'petfood' ? 'طعام حيوانات' : 'منتج عام'}»، لذلك نعرض بياناته كما
                وردت دون أي حكم.
              </p>
            </div>
          </section>
          <section className="result-summary">
            <h2>بيانات المنتج</h2>
            <p className="product-brand">
              {record.name || 'منتج بلا اسم'} {record.brand ? `— ${record.brand}` : ''}
            </p>
            {record.ingredientsText && <p className="ingredients-text">{record.ingredientsText}</p>}
            <p className="muted">
              المصدر: {record.source.replace(/_/g, ' ')} · الرخصة ODbL-1.0
            </p>
            <div className="result-actions">
              <Link to="/" className="button button-primary">
                <ScanIcon size={18} /> مسح منتج آخر
              </Link>
              {record.sourceUrl && (
                <a className="button button-ghost" href={record.sourceUrl} target="_blank" rel="noreferrer noopener">
                  صفحة المنتج في المصدر
                </a>
              )}
            </div>
          </section>
        </div>
      );
    }
    return (
      <div className="page">
        <EmptyState
          title="لا يوجد منتج ممسوح بعد"
          action={
            <Link to="/" className="button button-primary">
              <ScanIcon size={18} /> امسح باركود المنتج
            </Link>
          }
        >
          <p>بعد المسح تظهر هنا بطاقة المنتج والحكم السريع، ثم التفاصيل عند الطلب.</p>
        </EmptyState>
      </div>
    );
  }

  const unsupported = !record || record.kind === 'other' || record.kind === 'petfood';
  const verdict = unsupported
    ? {
        tone: 'unknown' as VerdictTone,
        title_ar: 'منتج خارج نطاق التقييم',
        message_ar:
          'مِعيار يقيّم الغذاء ومستحضرات التجميل فقط. نعرض بيانات المنتج كما وردت، دون حكم أو درجة.',
        points_ar: ['لم تُطبَّق أي قاعدة غذائية أو تجميلية.'],
      }
    : quickVerdict(result);
  const VerdictIcon = TONE_ICON[verdict.tone];

  // Cosmetic engine completeness counts matched ingredients, not label fields.
  // The product card must report label completeness instead.
  const completeness =
    result.kind === 'cosmetics' && record ? record.completeness : result.completeness;
  const missing = completeness.missing_ar;
  const share = async () => {
    const text = `${record?.name || result.product.name} — ${verdict.title_ar}. ${verdict.message_ar}`;
    try {
      if (navigator.share) await navigator.share({ title: 'مِعيار', text });
    } catch {
      /* the user cancelled the share sheet */
    }
  };

  return (
    <div className="page result-page">
      <div className="result-toolbar">
        <Link to="/" className="text-link">
          <ArrowIcon size={16} /> مسح منتج آخر
        </Link>
        <span className="muted">تقييم محلي · قاعدة المعرفة {result.kb_version}</span>
      </div>

      <section className="product-card">
        <div className="product-media">
          {record?.imageFrontUrl && !imageFailed ? (
            <img
              src={record.imageFrontUrl}
              alt={`صورة ${record.name || 'المنتج'}`}
              onError={() => setImageFailed(true)}
            />
          ) : (
            <span className="product-placeholder" aria-hidden="true">
              {record?.kind === 'cosmetics' ? 'تجميل' : record?.kind === 'food' ? 'غذاء' : 'منتج'}
            </span>
          )}
        </div>
        <div className="product-info">
          <span className="product-kind">
            {record?.kind === 'cosmetics'
              ? 'مستحضر تجميلي'
              : record?.kind === 'food'
                ? 'منتج غذائي'
                : 'منتج عام'}
          </span>
          <h1>{record?.name || result.product.name || 'منتج بلا اسم'}</h1>
          {record?.brand && <p className="product-brand">{record.brand}</p>}
          <p className="product-meta">
            {record?.quantity && <span dir="ltr">{record.quantity}</span>}
            {record?.gtin && (
              <span className="mono-label" dir="ltr">
                GTIN {record.gtin}
              </span>
            )}
          </p>
          {record?.sourceUrl && (
            <a
              className="text-link"
              href={record.sourceUrl}
              target="_blank"
              rel="noreferrer noopener"
            >
              صفحة المنتج في المصدر
            </a>
          )}
        </div>
      </section>

      <section className={`verdict-card verdict-${verdict.tone}`} aria-live="polite">
        <span className="verdict-icon" aria-hidden="true">
          <VerdictIcon size={28} />
        </span>
        <div>
          <span className="verdict-eyebrow">{TONE_LABEL[verdict.tone]}</span>
          <h2>{verdict.title_ar}</h2>
          <p>{verdict.message_ar}</p>
          {verdict.points_ar.length > 0 && (
            <ul className="verdict-points">
              {verdict.points_ar.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {!unsupported && (
        <section className="result-summary">
          <h2>ثلاثة أسطر تكفي</h2>
          <div className="summary-grid">
            <article className="summary-card">
              <h3>المكونات</h3>
              <p className="summary-number" dir="ltr">
                {result.ingredients.filter((item) => item.matched).length}
                <span className="summary-of"> / {result.ingredients.length}</span>
              </p>
              <p>
                {result.unknownIngredients.length > 0
                  ? `معروفة في الفهرس. ${arabicQuantity(
                      result.unknownIngredients.length,
                      UNMATCHED_INGREDIENTS,
                    )}.`
                  : 'كل المكونات المدرجة معروفة في الفهرس أو لم تحتج مطابقة.'}
              </p>
            </article>

            <article className="summary-card">
              <h3>{result.kind === 'food' ? 'التغذية' : 'الحدود والوسم'}</h3>
              {result.kind === 'food' ? (
                <>
                  <p className="summary-number">{result.npm.score ?? '—'}</p>
                  <p>
                    {result.npm.score === null
                      ? 'لا يمكن حساب نموذج FSA NPM لغياب حقول.'
                      : 'نقاط FSA NPM. ليست درجة سلامة، بل تصنيف إعلاني.'}
                  </p>
                </>
              ) : (
                <>
                  <p className="summary-number">{result.counts.restricted + result.counts.labelling}</p>
                  <p>
                    {result.counts.prohibited > 0
                      ? `${arabicQuantity(result.counts.prohibited, PROHIBITED_MATERIALS)}.`
                      : result.counts.restricted === 0 && result.counts.labelling === 0
                        ? 'لا قيود ولا وسم إلزامي في القائمة المطابقة.'
                        : `${[
                            result.counts.restricted > 0
                              ? arabicQuantity(result.counts.restricted, RESTRICTED_MATERIALS)
                              : '',
                            result.counts.labelling > 0
                              ? arabicQuantity(result.counts.labelling, LABELLED_MATERIALS)
                              : '',
                          ]
                            .filter(Boolean)
                            .join('، ')}.`}
                  </p>
                </>
              )}
            </article>

            <article className="summary-card">
              <h3>البيانات</h3>
              <p className="summary-number">{completeness.percent}%</p>
              <p>
                {missing.length === 0
                  ? 'الحقول الأساسية مكتملة.'
                  : `ينقص: ${missing.slice(0, 3).join('، ')}${missing.length > 3 ? '…' : ''}`}
              </p>
            </article>
          </div>
        </section>
      )}

      <div className="result-actions">
        <Link to="/report" className="button button-primary">
          التفاصيل الكاملة
        </Link>
        <Link to="/" className="button button-ghost">
          <ScanIcon size={18} /> مسح منتج آخر
        </Link>
        {typeof navigator !== 'undefined' && 'share' in navigator && (
          <button type="button" className="button button-ghost" onClick={() => void share()}>
            مشاركة الملخص
          </button>
        )}
      </div>

      {unsupported && record && (
        <section className="result-summary">
          <h2>بيانات المنتج</h2>
          {record.ingredientsText ? (
            <p className="ingredients-text">{record.ingredientsText}</p>
          ) : (
            <p className="muted">لا توجد قائمة مكونات محفوظة لهذا المنتج في القاعدة المفتوحة.</p>
          )}
          <p className="muted">
            المصدر: {record.source.replace(/_/g, ' ')} · الرخصة ODbL-1.0 · جُلب في{' '}
            {new Date(record.fetchedAt).toLocaleDateString('ar-LY')}
          </p>
        </section>
      )}

      <details className="result-why">
        <summary>لماذا لا نعطي درجة واحدة؟</summary>
        <p>
          الخطر ليس قابلية للخطر: وجود مادة خطرة لا يعني أن التعرض لها في هذا المنتج يسبب ضررًا. والدرجة
          الواحدة تخلط بين الحظر التنظيمي، وحدود التركيز، ونوع الاستخدام، ونقص البيانات.
        </p>
        <p>
          لذلك نفصل بين المحاور: المكونات، والحدود، واكتمال البيانات. ونعلن الجهل عندما تنقص المعلومة،
          بدل أن نفترض قيمة أو نمنح ثقة زائفة.
        </p>
        <p>
          التفاصيل المنهجية في <Link to="/methodology">صفحة المنهجية</Link>، والمصادر في{' '}
          <Link to="/sources">صفحة المصادر</Link>.
        </p>
      </details>

      <p className="result-disclaimer">
        هذا التقييم لا يغني عن قراءة الملصق أو استشارة مختص. الصور من Open Food Facts تحت CC BY-SA،
        والبيانات تحت ODbL-1.0.
      </p>
    </div>
  );
}
