import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import BarcodeScanner from '../components/BarcodeScanner';
import InstallBanner from '../components/InstallBanner';
import Onboarding from '../components/Onboarding';
import Sheet from '../components/Sheet';
import {
  AlertIcon,
  CameraIcon,
  FlaskIcon,
  LeafIcon,
  ScanIcon,
} from '../components/Icons';
import { useApp } from '../context/AppContext';
import { normalizeGtin } from '../lib/products/gtin';
import { lookupProduct } from '../lib/products/providers/openfacts';
import { evaluateProductRecord } from '../lib/products/evaluate';
import {
  getProduct,
  hasCompletedOnboarding,
  isExternalLookupEnabled,
  isFresh,
  listProducts,
  putEvaluation,
  putProduct,
  saveLastRecord,
} from '../lib/products/storage';
import type { ProductLookup, ProductRecord } from '../lib/products/types';
import { pushBackGuard } from '../lib/native-back';
import { loadCoverageIndexes } from '../database/coverage-load';
import type { CoverageIndexes } from '../database/coverage';
import { haptic, isAppShell, useShellMode } from '../lib/shell';

type Phase = 'idle' | 'fetching' | 'evaluating' | 'error';

function lookupError(lookup: Extract<ProductLookup, { kind: 'error' }>): string {
  switch (lookup.reason) {
    case 'rate_limited':
      return 'الخدمة مزدحمة الآن. انتظر قليلًا ثم أعد المحاولة.';
    case 'timeout':
      return 'انتهت مهلة الاتصال. تحقق من الشبكة ثم أعد المحاولة.';
    case 'server':
      return 'الخدمة غير متاحة مؤقتًا. أعد المحاولة بعد قليل.';
    default:
      return 'تعذّر الاتصال بقاعدة المنتجات. تحتاج اتصالًا في أول مسح لكل منتج.';
  }
}

export default function ScanPage() {
  const navigate = useNavigate();
  const shell = isAppShell(useShellMode());
  const { setResult } = useApp();
  const [showIntro, setShowIntro] = useState(() => !hasCompletedOnboarding());
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('');
  const [retryAfter, setRetryAfter] = useState(0);
  const [pending, setPending] = useState<ProductRecord | null>(null);
  const [recent, setRecent] = useState<ProductRecord[]>([]);
  const [external, setExternal] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const coverageRef = useRef<CoverageIndexes | null>(null);
  const mountedRef = useRef(true);

  const ensureCoverage = async (): Promise<CoverageIndexes | undefined> => {
    if (coverageRef.current) return coverageRef.current;
    try {
      coverageRef.current = await loadCoverageIndexes();
      return coverageRef.current;
    } catch {
      // The curated layer still works when the index asset is unavailable.
      coverageRef.current = {};
      return coverageRef.current;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    void listProducts(3).then((items) => {
      if (mountedRef.current) setRecent(items);
    });
    void isExternalLookupEnabled().then((value) => {
      if (mountedRef.current) setExternal(value);
    });
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (retryAfter <= 0) return;
    const timer = setTimeout(() => setRetryAfter((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [retryAfter]);

  // The hardware back button must close the camera before it leaves the screen.
  useEffect(() => {
    if (!scannerOpen) return undefined;
    return pushBackGuard(() => {
      setScannerOpen(false);
      return true;
    });
  }, [scannerOpen]);

  const fail = (text: string) => {
    setPhase('error');
    setMessage(text);
    void haptic('warning');
  };

  const finishEvaluation = async (record: ProductRecord) => {
    if (record.kind === 'other' || record.kind === 'petfood') {
      saveLastRecord(record);
      void haptic('select');
      navigate('/result');
      return;
    }
    if (record.kind === 'food' && record.foodType == null) {
      setPending(record);
      setPhase('idle');
      setMessage('');
      void haptic('select');
      return;
    }

    setPhase('evaluating');
    setMessage('نطابق المكونات مع فهرس قاعدة المعرفة...');
    const coverage = await ensureCoverage();
    const result = evaluateProductRecord(record, coverage);
    if (!result) {
      fail('تعذّر تقييم هذا النوع من المنتجات.');
      return;
    }
    const withEvaluation: ProductRecord = { ...record, evaluationId: result.id };
    await putProduct(withEvaluation);
    await putEvaluation(result, withEvaluation.gtin);
    saveLastRecord(withEvaluation);
    setResult(result);
    void haptic('success');
    navigate('/result');
  };

  const handleCode = async (input: string, hint?: string | null) => {
    abortRef.current?.abort();
    setPending(null);
    setRetryAfter(0);

    const info = normalizeGtin(input, hint);
    if (!info.valid) {
      fail(info.reason_ar || 'الباركود غير صالح. أعد المسح أو أدخل الرقم يدويًا.');
      return;
    }
    if (info.internal) {
      fail('هذا رقم توزيع داخلي لمتجر، ولا يرتبط بمنتج عالمي. أدخل البيانات يدويًا أو امسح باركودًا آخر.');
      return;
    }

    setPhase('fetching');
    setMessage('نتحقق من الرقم في ذاكرة الجهاز...');

    const cached = await getProduct(info.normalized);
    if (cached && isFresh(cached)) {
      await finishEvaluation(cached);
      return;
    }
    const stale = cached;

    if (!external) {
      fail('البحث الخارجي معطّل من الإعدادات، ولا توجد نسخة محفوظة من هذا المنتج.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setMessage('نجلب بيانات المنتج من القاعدة المفتوحة...');
    const lookup = await lookupProduct(info.normalized, { signal: controller.signal });
    if (!mountedRef.current || controller.signal.aborted) return;

    if (lookup.kind === 'not_found') {
      fail(
        `لم نجد المنتج ${info.normalized} في قاعدة المنتجات المفتوحة. قد يكون جديدًا أو غير مسجّل. يمكنك إدخال بياناته يدويًا.`,
      );
      return;
    }
    if (lookup.kind === 'error') {
      // A saved copy is better than a dead end when the service is unreachable.
      if (stale) {
        await finishEvaluation(stale);
        return;
      }
      if (lookup.retryAfterSeconds) setRetryAfter(Math.ceil(lookup.retryAfterSeconds));
      fail(lookupError(lookup));
      return;
    }

    await putProduct(lookup.product);
    await finishEvaluation(lookup.product);
  };

  const answerFoodType = (foodType: 'food' | 'drink') => {
    if (!pending) return;
    const record: ProductRecord = { ...pending, foodType };
    void putProduct(record);
    setPending(null);
    void haptic('select');
    void finishEvaluation(record);
  };

  const cancel = () => {
    abortRef.current?.abort();
    setPhase('idle');
    setMessage('');
    setRetryAfter(0);
  };

  const openScanner = () => {
    void haptic('tap');
    setPhase('idle');
    setMessage('');
    setScannerOpen(true);
  };

  const openManual = () => {
    void haptic('tap');
    setPhase('idle');
    setMessage('');
    setManualOpen(true);
  };

  const busy = phase === 'fetching' || phase === 'evaluating';

  return (
    <div className={`page scan-page${shell ? ' scan-page-app' : ''}`}>
      {showIntro && <Onboarding onDone={() => setShowIntro(false)} />}

      <section className="scan-hero">
        <span className="scan-eyebrow">{shell ? 'مِعيار' : 'مِعيار · مسح وتقييم'}</span>
        <h1>{shell ? 'ما هذا المنتج؟' : 'امسح باركود المنتج'}</h1>
        <p>
          {shell
            ? 'امسح الباركود، ونقرأ الملصق ونعرض إشارات واضحة في ثوان.'
            : 'نقرأ الملصق، نطابق المكونات مع قاعدة معيار، ونعرض إشارات واضحة في ثوان. لا حاجة لاختيار غذاء أو تجميل.'}
        </p>
      </section>

      {!busy && (
        <>
          <button type="button" className="scan-main-button" onClick={openScanner}>
            <span className="scan-frame" aria-hidden="true">
              <span className="scan-corner is-tr" />
              <span className="scan-corner is-tl" />
              <span className="scan-corner is-br" />
              <span className="scan-corner is-bl" />
              <ScanIcon size={44} />
            </span>
            <span className="scan-main-label">امسح الباركود</span>
            <span className="scan-main-hint">تفتح الكاميرا مباشرة، دون خطوات إضافية</span>
          </button>

          <div className="scan-quick">
            <button type="button" className="scan-quick-tile" onClick={openManual}>
              <CameraIcon size={20} />
              <span>إدخال يدوي</span>
            </button>
            <Link to="/food" className="scan-quick-tile" onClick={() => void haptic('tap')}>
              <LeafIcon size={20} />
              <span>بيانات غذاء</span>
            </Link>
            <Link to="/cosmetics" className="scan-quick-tile" onClick={() => void haptic('tap')}>
              <FlaskIcon size={20} />
              <span>بيانات تجميل</span>
            </Link>
          </div>
        </>
      )}

      {busy && (
        <section className="scan-progress" aria-live="polite">
          <div className="scan-progress-head">
            <span className="spinner" aria-hidden="true" />
            <strong>{phase === 'fetching' ? 'نجلب بيانات المنتج' : 'نقيّم المكونات'}</strong>
          </div>
          <ol className="scan-steps">
            <li className="is-done">التحقق من رقم الباركود</li>
            <li className={phase === 'fetching' ? 'is-current' : 'is-done'}>جلب بيانات المنتج</li>
            <li className={phase === 'evaluating' ? 'is-current' : ''}>تقييم المكونات</li>
          </ol>
          <p className="scan-message">{message}</p>
          <button type="button" className="text-button" onClick={cancel}>
            إلغاء
          </button>
        </section>
      )}

      {phase === 'error' && (
        <section className="scan-error" role="alert">
          <span className="scan-error-icon" aria-hidden="true">
            <AlertIcon size={22} />
          </span>
          <div className="scan-error-body">
            <strong>تعذّر إكمال المسح</strong>
            <p>{message}</p>
          </div>
          <div className="scan-error-actions">
            <button type="button" className="button button-primary" onClick={openScanner}>
              إعادة المسح
            </button>
            <button type="button" className="button button-ghost" onClick={openManual}>
              إدخال الرقم يدويًا
            </button>
            {retryAfter > 0 && <span className="muted">يمكنك المحاولة بعد {retryAfter} ثانية.</span>}
          </div>
          <p className="scan-error-manual">
            أو أدخل البيانات بنفسك:{' '}
            <Link to="/food" className="text-link">
              منتج غذائي
            </Link>
            <span aria-hidden="true"> · </span>
            <Link to="/cosmetics" className="text-link">
              مستحضر تجميلي
            </Link>
          </p>
        </section>
      )}

      {recent.length > 0 && (
        <section className="scan-recent">
          <div className="scan-recent-head">
            <h2>آخر ما مسحت</h2>
            <Link to="/history" className="text-link">
              كل السجل
            </Link>
          </div>
          <ul className="recent-list">
            {recent.map((item) => (
              <li key={item.gtin}>
                <button
                  type="button"
                  className="recent-item"
                  onClick={() => void handleCode(item.gtin)}
                >
                  {item.imageFrontUrl ? (
                    <img src={item.imageFrontUrl} alt="" loading="lazy" />
                  ) : (
                    <span className="recent-placeholder" aria-hidden="true">
                      {item.name.slice(0, 1) || 'م'}
                    </span>
                  )}
                  <span>
                    <strong>{item.name || 'منتج بلا اسم'}</strong>
                    <small>{item.brand || item.source.replace(/_/g, ' ')}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {shell && recent.length === 0 && (
        <section className="scan-first">
          <h2>ماذا يقرأ مِعيار؟</h2>
          <p>
            في الغذاء: المكونات والإضافات والقيم الغذائية. في التجميل: قائمة INCI والحدود التنظيمية
            والمواد المحظورة. النتيجة إشارات واضحة، لا درجة واحدة.
          </p>
        </section>
      )}

      <section className="scan-note">
        <h2>كيف نقيّم؟</h2>
        <p>
          <Link to="/food">الغذاء</Link> يُقيَّم بنموذج FSA NPM للمغذيات وبمطابقة الإضافات. و
          <Link to="/cosmetics">التجميل</Link> يُقيَّم بمطابقة INCI مع اللوائح والحدود. لا نعطي درجة واحدة،
          ولا نعتبر غياب الإشارة شهادة سلامة.
        </p>
        <p className="muted">
          بيانات المنتجات من Open Food Facts وOpen Beauty Facts تحت رخصة ODbL. الصور تحت CC BY-SA.
        </p>
      </section>

      <div className="scan-note-app">
        <Link to="/methodology" className="scan-note-link">
          كيف نقيّم؟
        </Link>
        <Link to="/sources" className="scan-note-link">
          المصادر
        </Link>
      </div>

      <InstallBanner />

      <Sheet open={manualOpen} title="إدخال الباركود يدويًا" onClose={() => setManualOpen(false)}>
        <form
          className="sheet-form"
          onSubmit={(event) => {
            event.preventDefault();
            setManualOpen(false);
            void handleCode(manual);
          }}
        >
          <label htmlFor="manual-barcode">رقم الباركود</label>
          <input
            id="manual-barcode"
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            placeholder="3017620422003"
          />
          <p className="field-hint">
            يقبل EAN-13 وEAN-8 وUPC-A وUPC-E وGTIN-14. نتحقق من رقم التحقق قبل البحث.
          </p>
          <button type="submit" className="button button-primary button-block">
            ابحث عن المنتج
          </button>
        </form>
      </Sheet>

      <Sheet
        open={pending !== null}
        title="سؤال واحد للتقييم"
        onClose={() => setPending(null)}
      >
        <p className="sheet-lead">
          هل هذا المنتج مشروب؟ يؤثر ذلك في أساس القيم الغذائية ونموذج التقييم.
        </p>
        <div className="sheet-choices">
          <button type="button" className="choice-button" onClick={() => answerFoodType('drink')}>
            نعم، مشروب
          </button>
          <button type="button" className="choice-button" onClick={() => answerFoodType('food')}>
            لا، طعام صلب
          </button>
        </div>
      </Sheet>

      {scannerOpen && (
        <BarcodeScanner
          onDecoded={(result) => {
            setScannerOpen(false);
            void handleCode(result.text, result.format);
          }}
          onManual={() => {
            setScannerOpen(false);
            setManualOpen(true);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
