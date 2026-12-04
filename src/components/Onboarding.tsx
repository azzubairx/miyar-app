import { useState } from 'react';
import { createPortal } from 'react-dom';
import { BookIcon, ScanIcon, ShieldIcon } from './Icons';
import { completeOnboarding } from '../lib/products/storage';

const SLIDES = [
  {
    icon: ScanIcon,
    title: 'امسح الباركود، ونحن نقرأ الملصق',
    text: 'وجّه الكاميرا إلى أي باركود منتج غذائي أو تجميلي. لا تحتاج إلى اختيار النوع؛ نكتشفه تلقائيًا.',
  },
  {
    icon: BookIcon,
    title: 'لا درجة واحدة، بل إشارات واضحة',
    text: 'نعرض حكمًا سريعًا من ثلاث حالات، مع أسباب قصيرة. التفاصيل الكاملة متاحة عند الحاجة.',
  },
  {
    icon: ShieldIcon,
    title: 'بياناتك تبقى على جهازك',
    text: 'المنتجات التي تمسحها تُحفظ محليًا لتعمل دون اتصال. لا حساب، ولا إعلانات، ولا إرسال لصورك.',
  },
];

export default function Onboarding({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];
  const Icon = slide.icon;
  const last = index === SLIDES.length - 1;

  const finish = () => {
    completeOnboarding();
    onDone();
  };

  return createPortal(
    <div className="onboarding" role="dialog" aria-modal="true" aria-label="التعريف بالتطبيق">
      <div className="onboarding-card">
        <button type="button" className="onboarding-skip" onClick={finish}>
          تخطي
        </button>
        <span className="onboarding-icon" aria-hidden="true">
          <Icon size={44} />
        </span>
        <h2>{slide.title}</h2>
        <p>{slide.text}</p>
        <div className="onboarding-dots" aria-hidden="true">
          {SLIDES.map((item, dot) => (
            <span key={item.title} className={dot === index ? 'is-active' : ''} />
          ))}
        </div>
        <div className="onboarding-actions">
          {index > 0 && (
            <button type="button" className="button button-ghost" onClick={() => setIndex(index - 1)}>
              السابق
            </button>
          )}
          <button
            type="button"
            className="button button-primary"
            onClick={() => (last ? finish() : setIndex(index + 1))}
          >
            {last ? 'ابدأ المسح' : 'التالي'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
