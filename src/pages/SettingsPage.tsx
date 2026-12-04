import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { meta } from '../database';
import { useApp } from '../context/AppContext';
import { clearHistory } from '../lib/history';
import {
  clearProducts,
  isExternalLookupEnabled,
  setExternalLookupEnabled,
} from '../lib/products/storage';

export default function SettingsPage() {
  const { clearHistory: clearContextHistory } = useApp();
  const [external, setExternal] = useState(true);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void isExternalLookupEnabled().then(setExternal);
  }, []);

  const toggleExternal = async () => {
    const next = !external;
    setExternal(next);
    await setExternalLookupEnabled(next);
    setSaved(next ? 'تم تفعيل البحث الخارجي.' : 'تم تعطيل البحث الخارجي. المنتجات المحفوظة تبقى متاحة.');
  };

  const wipe = async () => {
    if (!window.confirm('سيُحذف سجل المنتجات والتقييمات من هذا الجهاز. هل تريد المتابعة؟')) return;
    setBusy(true);
    await clearProducts();
    clearHistory();
    clearContextHistory();
    setBusy(false);
    setSaved('حُذفت البيانات المحلية.');
  };

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div>
          <span className="scan-eyebrow">الإعدادات</span>
          <h1>التحكم في التطبيق</h1>
          <p>كل الإعدادات محلية. لا حساب، ولا مزامنة، ولا إعلانات.</p>
        </div>
      </div>

      {saved && (
        <p className="settings-saved" role="status">
          {saved}
        </p>
      )}

      <section className="settings-group">
        <h2>البحث عن المنتجات</h2>
        <label className="settings-row">
          <span>
            <strong>البحث الخارجي في القواعد المفتوحة</strong>
            <small>
              يجلب بيانات المنتج من Open Food Facts وOpen Beauty Facts عند أول مسح. عند التعطيل يعمل
              التطبيق على المنتجات المحفوظة فقط.
            </small>
          </span>
          <input type="checkbox" checked={external} onChange={() => void toggleExternal()} />
        </label>
        <p className="settings-note">
          لا تُرسل الصور أو نصوص الملصقات إلى أي خادم. البحث يرسل رقم الباركود فقط.
        </p>
      </section>

      <section className="settings-group">
        <h2>البيانات</h2>
        <div className="settings-row">
          <span>
            <strong>حذف سجل المنتجات والتقييمات</strong>
            <small>يحذف كل ما حُفظ محليًا. لا يمكن التراجع.</small>
          </span>
          <button type="button" className="button button-ghost button-small" disabled={busy} onClick={() => void wipe()}>
            حذف
          </button>
        </div>
        <div className="settings-row">
          <span>
            <strong>إعادة شاشات التعريف</strong>
            <small>تظهر ثلاث شاشات قصيرة عند التشغيل التالي.</small>
          </span>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => {
              try {
                localStorage.removeItem('miyar.onboarded.v1');
              } catch {
                /* ignore */
              }
              setSaved('ستظهر شاشات التعريف عند إعادة فتح التطبيق.');
            }}
          >
            إعادة
          </button>
        </div>
      </section>

      <section className="settings-group">
        <h2>عن التطبيق</h2>
        <dl className="settings-meta">
          <div>
            <dt>الإصدار</dt>
            <dd>{meta.platform_version}</dd>
          </div>
          <div>
            <dt>قاعدة المعرفة</dt>
            <dd>{meta.version}</dd>
          </div>
          <div>
            <dt>آخر تحديث</dt>
            <dd>{meta.updated}</dd>
          </div>
          <div>
            <dt>الرخصة</dt>
            <dd>ODbL-1.0 لبيانات المنتجات، CC BY-SA للصور</dd>
          </div>
        </dl>
        <p className="settings-links">
          <Link to="/methodology">المنهجية</Link>
          <Link to="/sources">المصادر</Link>
          <Link to="/about">عن المنصة</Link>
          <Link to="/learn">تعلّم</Link>
        </p>
      </section>

      <section className="settings-group">
        <h2>الخصوصية</h2>
        <p>
          لا يجمع التطبيق معرّفات شخصية، ولا ينشئ حسابًا، ولا يستخدم أدوات تتبع إعلانية. الكاميرا تُستخدم
          لقراءة الباركود وتصوير الملصق فقط، والمعالجة داخل الجهاز.
        </p>
        <p className="muted">
          تُحفظ المنتجات والتقييمات في IndexedDB على جهازك، وتُحذف تلقائيًا بعد 30 يومًا أو عند مسح السجل.
        </p>
      </section>
    </div>
  );
}
