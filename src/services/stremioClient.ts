import type {
  StremioCatalogDescriptor,
  StremioCatalogResponse,
  StremioContentType,
  StremioManifest,
  StremioMetaResponse,
  StremioResource,
  StremioStreamsResponse,
  StremioSubtitlesResponse,
} from '../types/stremio';
import type { InstalledAddon } from '../types/app';

export interface CorsConfig {
  enabled: boolean;
  proxyUrl: string;
}

export function normalizeManifestUrl(rawUrl: string): string {
  let cleaned = rawUrl.trim();
  if (!cleaned) {
    throw new Error('Informe a URL do manifest.json do addon.');
  }
  if (cleaned.startsWith('stremio://')) {
    cleaned = `https://${cleaned.slice('stremio://'.length)}`;
  }
  if (!/^https?:\/\//i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }
  const url = new URL(cleaned);
  if (!url.pathname.endsWith('manifest.json')) {
    url.pathname = `${url.pathname.replace(/\/$/, '')}/manifest.json`;
  }
  return url.toString();
}

export function getAddonBaseUrl(transportUrl: string): string {
  return transportUrl.replace(/\/manifest\.json(\?.*)?$/i, '').replace(/\/$/, '');
}

export function getAddonConfigureUrl(transportUrl: string): string {
  const base = getAddonBaseUrl(transportUrl);
  return `${base}/configure`;
}

export function applyCorsProxy(targetUrl: string, cors?: CorsConfig): string {
  if (!cors?.enabled || !cors.proxyUrl.trim()) {
    return targetUrl;
  }
  const proxy = cors.proxyUrl.trim();
  if (proxy.includes('{url}')) {
    return proxy.replace('{url}', encodeURIComponent(targetUrl));
  }
  if (proxy.endsWith('=') || proxy.endsWith('?')) {
    return `${proxy}${encodeURIComponent(targetUrl)}`;
  }
  return `${proxy.replace(/\/$/, '')}/${targetUrl}`;
}

async function fetchJson<T>(url: string, cors?: CorsConfig, signal?: AbortSignal): Promise<T> {
  const finalUrl = applyCorsProxy(url, cors);
  const response = await fetch(finalUrl, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ao acessar ${url}`);
  }
  return (await response.json()) as T;
}

export async function fetchManifest(rawUrl: string, cors?: CorsConfig): Promise<{
  transportUrl: string;
  manifest: StremioManifest;
}> {
  const transportUrl = normalizeManifestUrl(rawUrl);
  const manifest = await fetchJson<StremioManifest>(transportUrl, cors);
  if (!manifest?.id || !manifest?.name || !Array.isArray(manifest.resources)) {
    throw new Error('Manifesto inválido para o protocolo Stremio v3.');
  }
  return { transportUrl, manifest };
}

export function getResourceNames(resources: StremioResource[]): string[] {
  return resources.map((res) => (typeof res === 'string' ? res : res.name));
}

export function addonSupportsResource(
  addon: InstalledAddon,
  resourceName: 'catalog' | 'meta' | 'stream' | 'subtitles',
  type?: StremioContentType,
  id?: string,
): boolean {
  if (!addon.enabled) return false;
  const { manifest } = addon;

  const matched = manifest.resources.find((res) =>
    typeof res === 'string' ? res === resourceName : res.name === resourceName,
  );
  if (!matched) return false;

  if (typeof matched !== 'string') {
    if (type && matched.types && matched.types.length > 0 && !matched.types.includes(type)) {
      return false;
    }
    if (id && matched.idPrefixes && matched.idPrefixes.length > 0) {
      if (!matched.idPrefixes.some((prefix) => id.startsWith(prefix))) {
        return false;
      }
    }
    return true;
  }

  if (type && manifest.types && manifest.types.length > 0 && !manifest.types.includes(type)) {
    return false;
  }

  if (id && manifest.idPrefixes && manifest.idPrefixes.length > 0) {
    if (!manifest.idPrefixes.some((prefix) => id.startsWith(prefix))) {
      return false;
    }
  }

  return true;
}

export function catalogSupportsExtra(catalog: StremioCatalogDescriptor, extraName: string): boolean {
  if (catalog.extra?.some((e) => e.name === extraName)) return true;
  if (catalog.extraSupported?.includes(extraName)) return true;
  return false;
}

export function catalogRequiresExtra(catalog: StremioCatalogDescriptor, extraName: string): boolean {
  if (catalog.extra?.some((e) => e.name === extraName && e.isRequired)) return true;
  if (catalog.extraRequired?.includes(extraName)) return true;
  return false;
}

export function buildCatalogUrl(
  transportUrl: string,
  type: string,
  catalogId: string,
  extra?: Record<string, string | number | undefined>,
): string {
  const base = getAddonBaseUrl(transportUrl);
  const extraEntries = Object.entries(extra ?? {}).filter(
    ([, val]) => val !== undefined && String(val).trim() !== '',
  );

  if (extraEntries.length === 0) {
    return `${base}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}.json`;
  }

  const encodedExtra = extraEntries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');

  return `${base}/catalog/${encodeURIComponent(type)}/${encodeURIComponent(catalogId)}/${encodedExtra}.json`;
}

export async function fetchCatalog(
  addon: InstalledAddon,
  type: string,
  catalogId: string,
  extra?: Record<string, string | number | undefined>,
  cors?: CorsConfig,
  signal?: AbortSignal,
): Promise<StremioCatalogResponse> {
  const url = buildCatalogUrl(addon.transportUrl, type, catalogId, extra);
  return fetchJson<StremioCatalogResponse>(url, cors, signal);
}

export async function fetchMeta(
  addon: InstalledAddon,
  type: string,
  id: string,
  cors?: CorsConfig,
  signal?: AbortSignal,
): Promise<StremioMetaResponse> {
  const base = getAddonBaseUrl(addon.transportUrl);
  const url = `${base}/meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`;
  return fetchJson<StremioMetaResponse>(url, cors, signal);
}

export async function fetchStreams(
  addon: InstalledAddon,
  type: string,
  id: string,
  cors?: CorsConfig,
  signal?: AbortSignal,
): Promise<StremioStreamsResponse> {
  const base = getAddonBaseUrl(addon.transportUrl);
  const url = `${base}/stream/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`;
  return fetchJson<StremioStreamsResponse>(url, cors, signal);
}

export async function fetchSubtitles(
  addon: InstalledAddon,
  type: string,
  id: string,
  extra?: { videoHash?: string; videoSize?: number; filename?: string },
  cors?: CorsConfig,
  signal?: AbortSignal,
): Promise<StremioSubtitlesResponse> {
  const base = getAddonBaseUrl(addon.transportUrl);
  const parts: string[] = [];
  if (extra?.videoHash) parts.push(`videoHash=${encodeURIComponent(extra.videoHash)}`);
  if (extra?.videoSize) parts.push(`videoSize=${encodeURIComponent(String(extra.videoSize))}`);
  if (extra?.filename) parts.push(`filename=${encodeURIComponent(extra.filename)}`);

  const url =
    parts.length > 0
      ? `${base}/subtitles/${encodeURIComponent(type)}/${encodeURIComponent(id)}/${parts.join('&')}.json`
      : `${base}/subtitles/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`;

  return fetchJson<StremioSubtitlesResponse>(url, cors, signal);
}
