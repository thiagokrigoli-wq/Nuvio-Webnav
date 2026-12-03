import { describe, expect, it } from 'vitest';
import {
  addonSupportsResource,
  applyCorsProxy,
  buildAddonEndpointUrl,
  buildCatalogUrl,
  getAddonConfigureUrl,
} from '../stremioClient';
import type { InstalledAddon } from '../../types/app';

describe('stremioClient', () => {
  it('preserves addon query parameters before appending endpoint paths', () => {
    const transportUrl = 'https://bingecat.example.com/u123/nuvio/manifest.json?bcv=48&lang=pt';
    expect(buildCatalogUrl(transportUrl, 'movie', 'top')).toBe(
      'https://bingecat.example.com/u123/nuvio/catalog/movie/top.json?bcv=48&lang=pt',
    );
    expect(buildCatalogUrl(transportUrl, 'series', 'top', { skip: 20, genre: 'Sci-Fi' })).toBe(
      'https://bingecat.example.com/u123/nuvio/catalog/series/top/skip=20&genre=Sci-Fi.json?bcv=48&lang=pt',
    );
    expect(buildAddonEndpointUrl(transportUrl, '/meta/series/tt0898266.json')).toBe(
      'https://bingecat.example.com/u123/nuvio/meta/series/tt0898266.json?bcv=48&lang=pt',
    );
    expect(getAddonConfigureUrl(transportUrl)).toBe(
      'https://bingecat.example.com/u123/nuvio/configure?bcv=48&lang=pt',
    );
  });

  it('formats CORS proxy URLs cleanly for workers, templates, and token query strings', () => {
    const target = 'https://api.torbox.app/v1/api/user/me?foo=1&bar=2';
    expect(applyCorsProxy(target, { enabled: false, proxyUrl: 'https://w.workers.dev/?url=' })).toBe(
      target,
    );
    expect(
      applyCorsProxy(target, { enabled: true, proxyUrl: 'https://w.workers.dev/?token=abc&url=' }),
    ).toBe(`https://w.workers.dev/?token=abc&url=${encodeURIComponent(target)}`);
    expect(applyCorsProxy(target, { enabled: true, proxyUrl: 'https://w.workers.dev' })).toBe(
      `https://w.workers.dev/?url=${encodeURIComponent(target)}`,
    );
    expect(
      applyCorsProxy(target, { enabled: true, proxyUrl: 'https://proxy.example.com/fetch?u={url}' }),
    ).toBe(`https://proxy.example.com/fetch?u=${encodeURIComponent(target)}`);
  });

  it('checks per-resource types and idPrefixes in addonSupportsResource', () => {
    const addon: InstalledAddon = {
      id: 'multi.res',
      transportUrl: 'https://addon.example.com/manifest.json',
      enabled: true,
      installedAt: 1,
      manifest: {
        id: 'multi.res',
        version: '1.0.0',
        name: 'Multi',
        types: ['movie', 'series'],
        resources: [
          { name: 'meta', types: ['movie'], idPrefixes: ['tmdb:'] },
          { name: 'meta', types: ['series'], idPrefixes: ['tt'] },
        ],
      },
    };

    expect(addonSupportsResource(addon, 'meta', 'movie', 'tmdb:123')).toBe(true);
    expect(addonSupportsResource(addon, 'meta', 'movie', 'tt123')).toBe(false);
    expect(addonSupportsResource(addon, 'meta', 'series', 'tt0898266')).toBe(true);
  });
});
