import { useEffect, useState } from 'react';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type ShellMode = 'native' | 'standalone' | 'mobile' | 'web';

function capacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const capacitor = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(capacitor?.isNativePlatform?.());
}

function standaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    Boolean((window.navigator as { standalone?: boolean }).standalone)
  );
}

/**
 * Decides how much chrome the app draws. The native shell and an installed PWA
 * get the app layout, a narrow browser window gets it too, and a desktop
 * browser keeps the informational site. `?shell=1` and `?shell=0` are escape
 * hatches for previewing either layout without changing the device.
 */
export function detectShellMode(): ShellMode {
  if (typeof window === 'undefined') return 'web';
  const override = new URLSearchParams(window.location.search).get('shell');
  if (override === '0') return 'web';
  if (override === '1') return 'mobile';
  if (capacitorNative()) return 'native';
  if (standaloneDisplay()) return 'standalone';
  if (window.matchMedia('(max-width: 860px)').matches) return 'mobile';
  return 'web';
}

export function useShellMode(): ShellMode {
  const [mode, setMode] = useState<ShellMode>(detectShellMode);

  useEffect(() => {
    const update = () => setMode(detectShellMode());
    const queries = [
      window.matchMedia('(max-width: 860px)'),
      window.matchMedia('(display-mode: standalone)'),
      window.matchMedia('(display-mode: fullscreen)'),
    ];
    for (const query of queries) query.addEventListener('change', update);
    window.addEventListener('orientationchange', update);
    return () => {
      for (const query of queries) query.removeEventListener('change', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return mode;
}

export function isAppShell(mode: ShellMode): boolean {
  return mode !== 'web';
}

export type HapticKind = 'tap' | 'select' | 'success' | 'warning' | 'error';

/**
 * Native haptics where the platform supports them, and a short vibration on
 * Android browsers. A rejected call is silent: feedback is never a reason to
 * block an action.
 */
export async function haptic(kind: HapticKind = 'tap'): Promise<void> {
  try {
    if (kind === 'tap') {
      await Haptics.impact({ style: ImpactStyle.Light });
      return;
    }
    if (kind === 'select') {
      await Haptics.selectionStart();
      await Haptics.selectionEnd();
      return;
    }
    const type =
      kind === 'success'
        ? NotificationType.Success
        : kind === 'warning'
          ? NotificationType.Warning
          : NotificationType.Error;
    await Haptics.notification({ type });
  } catch {
    /* no haptic engine on this device */
  }
}
