type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'landscape-primary' | 'portrait' | 'any') => Promise<void>;
  unlock?: () => void;
};

type WebkitVideoElement = HTMLVideoElement & {
  webkitDisplayingFullscreen?: boolean;
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
};

export function isAppleMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(pointer: coarse)').matches ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    isAppleMobileDevice()
  );
}

export async function lockLandscapeOrientation(): Promise<void> {
  if (!isMobileViewport()) return;
  try {
    const orientation = screen.orientation as LockableScreenOrientation | undefined;
    if (orientation?.lock) {
      await orientation.lock('landscape');
    }
  } catch {
    // iOS Safari and some browsers do not allow orientation.lock() from web pages
  }
}

export function unlockOrientation(): void {
  try {
    const orientation = screen.orientation as LockableScreenOrientation | undefined;
    orientation?.unlock?.();
  } catch {
    // Ignore unsupported unlock
  }
}

export async function enterImmersivePlayerMode(
  targetElement?: HTMLElement | null,
): Promise<void> {
  const el = targetElement ?? document.documentElement;
  if (!document.fullscreenElement && typeof el.requestFullscreen === 'function') {
    try {
      await el.requestFullscreen();
    } catch {
      // Fallback handled by VideoPlayer on iPhone Safari via webkitEnterFullscreen
    }
  }
  await lockLandscapeOrientation();
}

export async function exitImmersivePlayerMode(): Promise<void> {
  unlockOrientation();
  if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
    try {
      await document.exitFullscreen();
    } catch {
      // Ignore exit error
    }
  }
}

export async function togglePlayerFullscreen(
  containerEl: HTMLElement | null,
  videoEl: HTMLVideoElement | null,
): Promise<void> {
  const webkitVideo = videoEl as WebkitVideoElement | null;
  if (!containerEl) return;

  if (webkitVideo?.webkitDisplayingFullscreen) {
    webkitVideo.webkitExitFullscreen?.();
    unlockOrientation();
    return;
  }

  if (!document.fullscreenElement) {
    if (typeof containerEl.requestFullscreen === 'function') {
      try {
        await containerEl.requestFullscreen();
        await lockLandscapeOrientation();
        return;
      } catch {
        // Fall back to iPhone native video fullscreen below
      }
    }
    webkitVideo?.webkitEnterFullscreen?.();
  } else {
    await exitImmersivePlayerMode();
  }
}
