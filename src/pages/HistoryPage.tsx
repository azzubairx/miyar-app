import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { EmptyState } from '../components/ui';
import { ScanIcon, TrashIcon } from '../components/Icons';
import { clearHistory } from '../lib/history';
import {
  clearProducts,
  getEvaluationForGtin,
  listProducts,
  saveLastRecord,
} from '../lib/products/storage';
import type { ProductRecord } from '../lib/products/types';

const KIND_LABEL: Record<ProductRecord['kind'], string> = {
  food: 'غذاء',
  cosmetics: 'تجميل',
  petfood: 'طعام حيوانات',
  other: 'منتج عام',
};

export default function HistoryPage() {
  const navigate = useNavigate();
  const { history, openHistory, setResult, clearHistory: clearContextHistory } = useApp();
  const [items, setItems] = useState<ProductRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void listProducts(100)
      .then(setItems)
      .finally(() => setLoading(false));
  }, []);

  const open = async (record: ProductRecord) => {
    const stored = await getEvaluationForGtin(record.gtin);
    if (!stored) {
      saveLastRecord(record);
      navigate('/result');
      return;
    }
    saveLastRecord(record);
    setResult(stored.result);
    navigate('/result');
  };

  const clearAll = async () => {
    await clearProducts();
    clearHistory();
    clearContextHistory();
    setItems([]);
  };

  return (
    <div className="page history-page">
      <div className="page-head">
        <div>
          <span className="scan-eyebrow">السجل المحلي</span>
          <h1>ما مسحته سابقًا</h1>
          <p>يُحفظ على هذا الجهاز فقط، ويعمل دون اتصال. تحذف العناصر تلقائيًا بعد 30 يومًا.</p>
        </div>
        {items.length > 0 && (
          <button type="button" className="button button-ghost button-small" onClick={() => void clearAll()}>
            <TrashIcon size={16} /> مسح السجل
          </button>
        )}
      </div>

      {loading ? (
        <p className="muted">جارٍ تحميل السجل المحلي…</p>
      ) : items.length === 0 ? (
        <EmptyState
          title="السجل فارغ"
          action={
            <Link to="/" className="button button-primary">
              <ScanIcon size={18} /> امسح أول منتج
            </Link>
          }
        >
          <p>كل منتج تمسحه يُحفظ هنا مع بياناته وتقييمه، ليعمل دون اتصال.</p>
        </EmptyState>
      ) : (
        <ul className="history-grid">
          {items.map((item) => (
            <li key={item.gtin}>
              <button type="button" className="history-card" onClick={() => void open(item)}>
                <span className="history-media">
                  {item.imageFrontUrl ? (
                    <img src={item.imageFrontUrl} alt="" loading="lazy" />
                  ) : (
                    <span aria-hidden="true">{item.name.slice(0, 1) || 'م'}</span>
                  )}
                </span>
                <span className="history-body">
                  <strong>{item.name || 'منتج بلا اسم'}</strong>
                  <small>{item.brand || 'بلا علامة تجارية'}</small>
                  <span className="history-meta">
                    <span className={`badge badge-${item.kind === 'food' ? 'green' : 'amber'}`}>
                      {KIND_LABEL[item.kind]}
                    </span>
                    <span>{new Date(item.fetchedAt).toLocaleDateString('ar-LY')}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="muted history-note">
        لا يُرسل السجل إلى أي خادم. مسحه هنا يحذف المنتجات والتقييمات المحفوظة فقط.
      </p>

      {history.length > 0 && (
        <section className="legacy-history">
          <h2>تقييمات محفوظة قبل تحديث التطبيق</h2>
          <p className="muted">
            حُفظت بلا باركود، لذلك تبقى منفصلة عن سجل المسح. تُفتح كما هي دون ربطها بمنتج.
          </p>
          <ul className="legacy-list">
            {history.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="legacy-item"
                  onClick={() => {
                    if (openHistory(item.id)) navigate('/report');
                  }}
                >
                  <strong>{item.product_name || 'منتج بلا اسم'}</strong>
                  <small>
                    {item.brand && <span dir="auto">{item.brand}</span>}
                    {item.brand ? ' · ' : ''}
                    <span dir="ltr">{new Date(item.created_at).toLocaleDateString('ar-LY')}</span>
                  </small>
                  <span>{item.summary_ar}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
