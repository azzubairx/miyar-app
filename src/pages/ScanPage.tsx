import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import BarcodeScanner from '../components/BarcodeScanner';
import InstallBanner from '../components/InstallBanner';
import Onboarding from '../components/Onboarding';
import { CameraIcon, ScanIcon } from '../components/Icons';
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
  const mountedRef = useRef(true);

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
  };

  const finishEvaluation = async (record: ProductRecord) => {
    if (record.kind === 'other' || record.kind === 'petfood') {
      saveLastRecord(record);
      navigate('/result');
      return;
    }
    if (record.kind === 'food' && record.foodType == null) {
      setPending(record);
      setPhase('idle');
      setMessage('');
      return;
    }

    setPhase('evaluating');
    setMessage('نقيّم المكونات بقاعدة المعرفة المحلية...');
    const result = evaluateProductRecord(record);
    if (!result) {
      fail('تعذّر تقييم هذا النوع من المنتجات.');
      return;
    }
    const withEvaluation: ProductRecord = { ...record, evaluationId: result.id };
    await putProduct(withEvaluation);
    await putEvaluation(result, withEvaluation.gtin);
    saveLastRecord(withEvaluation);
    setResult(result);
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
    void finishEvaluation(record);
  };

  const cancel = () => {
    abortRef.current?.abort();
    setPhase('idle');
    setMessage('');
    setRetryAfter(0);
  };

  const openScanner = () => {
    setPhase('idle');
    setMessage('');
    setScannerOpen(true);
  };

  return (
    <div className="page scan-page">
      {showIntro && <Onboarding onDone={() => setShowIntro(false)} />}

      <section className="scan-hero">
        <span className="scan-eyebrow">مِعيار · مسح وتقييم</span>
        <h1>امسح باركود المنتج</h1>
        <p>
          نقرأ الملصق، نطابق المكونات مع قاعدة معيار، ونعرض إشارات واضحة في ثوان. لا حاجة لاختيار غذاء أو تجميل.
        </p>
        <button type="button" className="scan-main-button" onClick={openScanner}>
          <ScanIcon size={30} />
          <span>امسح باركود المنتج</span>
        </button>
        <div className="scan-secondary">
          <button type="button" className="button button-ghost" onClick={() => setManualOpen((value) => !value)}>
            <CameraIcon size={18} /> إدخال الرقم يدويًا
          </button>
          <Link to="/food" className="text-link">
            إدخال بيانات غذاء
          </Link>
          <Link to="/cosmetics" className="text-link">
            إدخال بيانات تجميل
          </Link>
        </div>
      </section>

      {manualOpen && (
        <form
          className="scan-manual"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCode(manual);
          }}
        >
          <label htmlFor="manual-barcode">رقم الباركود</label>
          <div className="scan-manual-row">
            <input
              id="manual-barcode"
              inputMode="numeric"
              autoComplete="off"
              value={manual}
              onChange={(event) => setManual(event.target.value)}
              placeholder="مثال: 3017620422003"
            />
            <button type="submit" className="button button-primary">
              ابحث
            </button>
          </div>
          <p className="field-hint">
            يقبل EAN-13 وEAN-8 وUPC-A وUPC-E وGTIN-14. نتحقق من رقم التحقق قبل البحث.
          </p>
        </form>
      )}

      {phase !== 'idle' && (
        <section className="scan-progress" aria-live="polite">
          <div className="scan-progress-head">
            <span className={`spinner ${phase === 'error' ? 'is-error' : ''}`} aria-hidden="true" />
            <strong>{phase === 'error' ? 'تعذّر إكمال المسح' : 'جارٍ العمل'}</strong>
          </div>
          <ol className="scan-steps">
            <li className={phase === 'fetching' ? 'is-current' : 'is-done'}>التحقق من رقم الباركود</li>
            <li className={phase === 'fetching' ? 'is-current' : phase === 'evaluating' ? 'is-done' : ''}>
              جلب بيانات المنتج
            </li>
            <li className={phase === 'evaluating' ? 'is-current' : ''}>تقييم المكونات</li>
          </ol>
          <p className="scan-message">{message}</p>
          {phase === 'error' ? (
            <div className="scan-error-actions">
              <button type="button" className="button button-primary" onClick={openScanner}>
                إعادة المسح
              </button>
              <button type="button" className="button button-ghost" onClick={() => setManualOpen(true)}>
                إدخال الرقم يدويًا
              </button>
              {retryAfter > 0 && <span className="muted">يمكنك المحاولة بعد {retryAfter} ثانية.</span>}
            </div>
          ) : null}
          {phase === 'error' ? (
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
          ) : (
            <button type="button" className="text-button" onClick={cancel}>
              إلغاء
            </button>
          )}
        </section>
      )}

      {pending && (
        <section className="scan-question" aria-live="polite">
          <h2>سؤال واحد للتقييم</h2>
          <p>هل هذا المنتج مشروب؟ يؤثر ذلك في أساس القيم الغذائية ونموذج التقييم.</p>
          <div className="scan-question-actions">
            <button type="button" className="button button-primary" onClick={() => answerFoodType('drink')}>
              نعم، مشروب
            </button>
            <button type="button" className="button button-ghost" onClick={() => answerFoodType('food')}>
              لا، طعام صلب
            </button>
          </div>
        </section>
      )}

      <InstallBanner />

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
                <Link to="/history" className="recent-item">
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
                </Link>
              </li>
            ))}
          </ul>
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
