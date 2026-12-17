import { useEffect, useState } from 'react';

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function isNativeCapacitorApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function isBrowserFullscreenSupported(): boolean {
  if (typeof document === 'undefined' || isNativeCapacitorApp()) return false;
  const el = document.documentElement as FullscreenElement;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen);
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export async function enterImmersiveFullscreen(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (isNativeCapacitorApp()) return true;

  const el = document.documentElement as FullscreenElement;
  let ok = isFullscreenActive();

  if (!ok) {
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        ok = true;
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        ok = true;
      }
    } catch {
      try {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
          ok = true;
        }
      } catch {
        ok = false;
      }
    }
  }

  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orientation?.lock) {
      await orientation.lock('landscape');
    }
  } catch {
    // Orientation lock is only allowed on supported mobile browsers/PWAs
  }

  return ok;
}

export async function exitImmersiveFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc = document as FullscreenDocument;
  try {
    if (doc.fullscreenElement && doc.exitFullscreen) {
      await doc.exitFullscreen();
    } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore exit failures
  }
}

export function useFullscreenState() {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => isFullscreenActive());
  const supported = isBrowserFullscreenSupported();

  useEffect(() => {
    const onChange = () => setIsFullscreen(isFullscreenActive());
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (isFullscreenActive()) {
      exitImmersiveFullscreen();
    } else {
      enterImmersiveFullscreen();
    }
  };

  return { isFullscreen, supported, toggleFullscreen };
}
