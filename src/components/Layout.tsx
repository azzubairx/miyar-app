import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BackIcon,
  BookIcon,
  CloseIcon,
  HistoryIcon,
  MenuIcon,
  ScanIcon,
  SettingsIcon,
} from './Icons';
import { meta } from '../database';
import { runBackGuard } from '../lib/native-back';
import { haptic, isAppShell, useShellMode } from '../lib/shell';

const NAV = [
  { to: '/', label: 'مسح', end: true },
  { to: '/learn', label: 'تعلّم' },
  { to: '/food', label: 'الغذاء' },
  { to: '/cosmetics', label: 'التجميل' },
  { to: '/knowledge', label: 'قاعدة المعرفة' },
  { to: '/methodology', label: 'المنهجية' },
  { to: '/sources', label: 'المصادر' },
  { to: '/about', label: 'عن المنصة' },
];

const BOTTOM_NAV = [
  { to: '/', label: 'مسح', icon: ScanIcon, end: true },
  { to: '/history', label: 'السجل', icon: HistoryIcon },
  { to: '/learn', label: 'تعلّم', icon: BookIcon },
  { to: '/settings', label: 'الإعدادات', icon: SettingsIcon },
];

const APP_TITLES: Record<string, string> = {
  '/': 'مِعيار',
  '/result': 'نتيجة المنتج',
  '/history': 'السجل',
  '/settings': 'الإعدادات',
  '/learn': 'عن مِعيار',
  '/food': 'إدخال غذاء',
  '/cosmetics': 'إدخال تجميل',
  '/report': 'التقرير الكامل',
  '/knowledge': 'قاعدة المعرفة',
  '/methodology': 'المنهجية',
  '/sources': 'المصادر',
  '/about': 'عن المنصة',
  '/changelog': 'سجل التغييرات',
};

const ROOT_ROUTES = new Set(['/', '/history', '/learn', '/settings']);

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 40 40" width="40" height="40" fill="none">
        <rect x="1" y="1" width="38" height="38" rx="6" stroke="currentColor" strokeWidth="1.4" />
        <path d="M12 28V13l8 9 8-9v15" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
        <circle cx="20" cy="31.5" r="1.6" fill="currentColor" />
      </svg>
    </span>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link to="/" className="brand" aria-label="مِعيار — المسح">
          <BrandMark />
          <span className="brand-text">
            <strong>مِعيار</strong>
            <small>امسح · افهم · قرّر</small>
          </span>
        </Link>

        <button
          type="button"
          className="nav-toggle"
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <CloseIcon size={22} /> : <MenuIcon size={22} />}
          <span>{open ? 'إغلاق' : 'القائمة'}</span>
        </button>

        <nav id="site-nav" className={`site-nav ${open ? 'is-open' : ''}`} aria-label="التنقل الرئيسي">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => (isActive ? 'nav-link is-active' : 'nav-link')}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}

function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="التنقل السريع">
      {BOTTOM_NAV.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => (isActive ? 'bottom-link is-active' : 'bottom-link')}
          >
            <Icon size={22} />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <BrandMark />
          <div>
            <strong>مِعيار</strong>
            <p>منصة عربية مستقلة تقرأ الملصق بالعلم، لا بالشعارات.</p>
          </div>
        </div>

        <div className="footer-col">
          <h3>التطبيق</h3>
          <Link to="/">مسح باركود</Link>
          <Link to="/history">السجل المحلي</Link>
          <Link to="/settings">الإعدادات</Link>
          <Link to="/report">التقرير</Link>
        </div>

        <div className="footer-col">
          <h3>المنصة</h3>
          <Link to="/food">تحليل غذائي</Link>
          <Link to="/cosmetics">تحليل تجميلي</Link>
          <Link to="/knowledge">قاعدة المعرفة</Link>
          <Link to="/learn">تعلّم</Link>
        </div>

        <div className="footer-col">
          <h3>الشفافية</h3>
          <Link to="/methodology">المنهجية</Link>
          <Link to="/sources">المصادر</Link>
          <Link to="/changelog">سجل التغييرات</Link>
          <Link to="/about">عن المنصة</Link>
        </div>

        <div className="footer-col footer-meta">
          <h3>الإصدار</h3>
          <p>قاعدة المعرفة {meta.version}</p>
          <p>آخر مراجعة: {meta.updated}</p>
          <p className="footer-note">
            لا تُغني هذه المنصة عن الاستشارة الطبية أو الغذائية، ولا تصدر حكمًا على سلامة منتج بعينه.
          </p>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} مِعيار — محتوى عربي، منهجية مفتوحة.</span>
        <span>لا درجات تجميلية مركبة. لا أحكام بلا دليل.</span>
      </div>
    </footer>
  );
}

/**
 * The in-app navigation bar: one title, a back control on nested screens, and a
 * scan shortcut everywhere except the scan screen itself.
 */
function AppBar({ title, root }: { title: string; root: boolean }) {
  const navigate = useNavigate();
  const onScan = title === 'مِعيار';

  return (
    <header className="app-bar">
      <div className="app-bar-inner">
        {root ? (
          <span className="app-bar-mark" aria-hidden="true">
            <BrandMark />
          </span>
        ) : (
          <button
            type="button"
            className="app-bar-button"
            aria-label="رجوع"
            onClick={() => {
              void haptic('tap');
              if (window.history.length > 1) navigate(-1);
              else navigate('/');
            }}
          >
            <BackIcon size={22} />
          </button>
        )}
        <h1 className="app-bar-title">{title}</h1>
        {onScan ? (
          <span className="app-bar-spacer" aria-hidden="true" />
        ) : (
          <Link
            to="/"
            className="app-bar-button"
            aria-label="مسح منتج"
            onClick={() => void haptic('tap')}
          >
            <ScanIcon size={21} />
          </Link>
        )}
      </div>
    </header>
  );
}

function AppTabs() {
  return (
    <nav className="app-tabs" aria-label="التنقل الرئيسي">
      {BOTTOM_NAV.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => (isActive ? 'app-tab is-active' : 'app-tab')}
            onClick={() => void haptic('tap')}
          >
            <span className="app-tab-icon">
              <Icon size={22} />
            </span>
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

function useAndroidBack() {
  const navigate = useNavigate();
  useEffect(() => {
    const capacitor = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (!capacitor?.isNativePlatform?.()) return;
    let remove: (() => void) | undefined;
    void import('@capacitor/app').then(({ App }) => {
      void App.addListener('backButton', ({ canGoBack }) => {
        if (runBackGuard()) return;
        if (canGoBack) navigate(-1);
        else void App.exitApp();
      }).then((handle) => {
        remove = () => void handle.remove();
      });
    });
    return () => remove?.();
  }, [navigate]);
}

export default function Layout() {
  const location = useLocation();
  const mode = useShellMode();
  const shell = isAppShell(mode);
  useAndroidBack();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
  }, [location.pathname]);

  useEffect(() => {
    document.documentElement.classList.toggle('shell-mode', shell);
    const theme = document.querySelector('meta[name="theme-color"]');
    if (theme) theme.setAttribute('content', shell ? '#f6f1e7' : '#123c36');
    return () => document.documentElement.classList.remove('shell-mode');
  }, [shell]);

  if (!shell) {
    return (
      <div className="app-shell">
        <a className="skip-link" href="#main">
          تجاوز إلى المحتوى
        </a>
        <Header />
        <main id="main" className="site-main">
          <Outlet />
        </main>
        <Footer />
        <BottomNav />
      </div>
    );
  }

  const title = APP_TITLES[location.pathname] ?? 'مِعيار';
  const root = ROOT_ROUTES.has(location.pathname);

  return (
    <div className="app-shell is-app">
      <a className="skip-link" href="#main">
        تجاوز إلى المحتوى
      </a>
      <AppBar title={title} root={root} />
      <main id="main" className="app-main">
        <div className="screen" key={location.pathname}>
          <Outlet />
        </div>
      </main>
      <AppTabs />
    </div>
  );
}
