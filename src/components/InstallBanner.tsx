import { useEffect, useState } from 'react';
import { CloseIcon, ScanIcon } from './Icons';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'miyar.installDismissed.v1';

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const native = Boolean((window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
  return (
    native ||
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((window.navigator as { standalone?: boolean }).standalone)
  );
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export default function InstallBanner() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);
  const [hidden, setHidden] = useState(() => {
    if (isStandalone()) return true;
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (hidden) return;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    if (isIos() && !isStandalone()) setIosHint(true);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, [hidden]);

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
  };

  const install = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    await promptEvent.userChoice;
    setPromptEvent(null);
    dismiss();
  };

  if (hidden || (!promptEvent && !iosHint)) return null;

  return (
    <div className="install-banner" role="region" aria-label="تثبيت التطبيق">
      <span className="install-icon" aria-hidden="true">
        <ScanIcon size={22} />
      </span>
      <div className="install-body">
        <strong>ثبّت مِعيار على هاتفك</strong>
        {iosHint ? (
          <p>
            في سفاري: اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية». يعمل التطبيق بعدها بملء الشاشة.
          </p>
        ) : (
          <p>يعمل بملء الشاشة، ويفتح أسرع، ويحفظ المنتجات دون اتصال.</p>
        )}
      </div>
      {promptEvent && (
        <button type="button" className="button button-primary button-small" onClick={install}>
          تثبيت
        </button>
      )}
      <button type="button" className="icon-button" aria-label="إخفاء" onClick={dismiss}>
        <CloseIcon size={18} />
      </button>
    </div>
  );
}
