import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  consumeInfuseCallbackFromLocation,
  parseRuntimeSeconds,
  prepareInfuseCallback,
} from '../infuseCallback';

function createMockWindow(href: string) {
  const url = new URL(href);
  const store = new Map<string, string>();
  const mockWindow = {
    location: {
      origin: url.origin,
      pathname: url.pathname,
      search: url.search,
      hash: url.hash,
    },
    history: {
      replaceState: vi.fn((_s: unknown, _t: string, nextUrl: string) => {
        const next = new URL(nextUrl, url.origin);
        mockWindow.location.pathname = next.pathname;
        mockWindow.location.search = next.search;
        mockWindow.location.hash = next.hash;
      }),
    },
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };
  return mockWindow;
}

describe('infuseCallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses runtime strings in hours/minutes or plain minutes', () => {
    expect(parseRuntimeSeconds('1h 45m')).toBe(6300);
    expect(parseRuntimeSeconds('95 min')).toBe(5700);
    expect(parseRuntimeSeconds(undefined)).toBeUndefined();
  });

  it('builds callback URL and recovers context without mangling query inside lastPlayedUrl', () => {
    const win = createMockWindow('https://thiagokrigoli-wq.github.io/Nuvio-Webnav/#/details/series/tt123');
    vi.stubGlobal('window', win);

    const cbUrl = prepareInfuseCallback({
      profileId: 'profile-1',
      metaId: 'tt123',
      type: 'series',
      name: 'Teste',
      season: 2,
      episode: 5,
      streamUrl: 'https://cdn.example.com/ep5.mp4',
      knownDuration: 3000,
    });

    expect(cbUrl).toBeTruthy();
    const parsedCb = new URL(cbUrl!);
    // Simulate Infuse appending a second '?' before position & lastPlayedUrl containing ?token=
    win.location.search = `${parsedCb.search}?position=1500&lastPlayedUrl=https://cdn.example.com/ep5.mp4?token=xyz`;

    const result = consumeInfuseCallbackFromLocation();
    expect(result).not.toBeNull();
    expect(result?.profileId).toBe('profile-1');
    expect(result?.position).toBe(1500);
    expect(result?.duration).toBe(3000);
    expect(result?.season).toBe(2);
    expect(result?.episode).toBe(5);
    expect(result?.streamUrl).toBe('https://cdn.example.com/ep5.mp4?token=xyz');
    expect(win.history.replaceState).toHaveBeenCalled();
  });

  it('rejects empty position so watch progress is never reset to 0', () => {
    const win = createMockWindow(
      'https://example.com/?nuvio_cb=infuse&type=movie&id=tt999&position=',
    );
    vi.stubGlobal('window', win);

    expect(consumeInfuseCallbackFromLocation()).toBeNull();
  });
});
