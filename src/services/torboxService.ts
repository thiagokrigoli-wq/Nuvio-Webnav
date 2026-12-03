import { applyCorsProxy, type CorsConfig } from './stremioClient';
import { buildMagnetUrl } from './streamParser';
import type { StremioStream } from '../types/stremio';

const TORBOX_BASE_URL = 'https://api.torbox.app';

interface TorboxEnvelope<T> {
  success?: boolean;
  data?: T;
  error?: string;
  detail?: string;
}

export interface TorboxDeviceAuth {
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  friendlyVerificationUrl: string;
  intervalSeconds: number;
}

export interface TorboxCachedItem {
  name?: string;
  size?: number;
  hash?: string;
}

interface TorboxTorrentFile {
  id?: number;
  name?: string;
  short_name?: string;
  absolute_path?: string;
  mimetype?: string;
  size?: number;
}

interface TorboxTorrentData {
  id?: number;
  hash?: string;
  name?: string;
  files?: TorboxTorrentFile[];
}

async function torboxFetch<T>(
  path: string,
  options: RequestInit = {},
  apiKey?: string,
  cors?: CorsConfig,
  signal?: AbortSignal,
): Promise<TorboxEnvelope<T>> {
  const targetUrl = `${TORBOX_BASE_URL}${path}`;
  const finalUrl = applyCorsProxy(targetUrl, cors);

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }

  const res = await fetch(finalUrl, {
    ...options,
    headers,
    signal: signal ?? options.signal,
  }).catch((err) => {
    const isDirectWithoutProxy = !cors?.enabled || !cors?.proxyUrl?.trim();
    if (isDirectWithoutProxy) {
      const corsErr = new Error(
        'A API do TorBox (api.torbox.app) bloqueia chamadas diretas do navegador por CORS ("Failed to fetch"). Ative um CORS Proxy nas Configurações (Cloudflare Worker gratuito) ou use addons com TorBox integrado (Comet / MediaFusion / Torrentio).',
      ) as Error & { isCorsOrNetwork?: boolean };
      corsErr.isCorsOrNetwork = true;
      throw corsErr;
    }
    const netErr = new Error(
      err instanceof Error ? err.message : 'Falha de rede ao acessar TorBox via CORS Proxy.',
    ) as Error & { isCorsOrNetwork?: boolean };
    netErr.isCorsOrNetwork = true;
    throw netErr;
  });

  const text = await res.text();
  let json: TorboxEnvelope<T> = {};
  if (text) {
    try {
      json = JSON.parse(text) as TorboxEnvelope<T>;
    } catch {
      json = { success: false, detail: text };
    }
  }

  if (!res.ok || json.success !== true) {
    const msg = json.detail || json.error || `TorBox HTTP ${res.status}`;
    const err = new Error(msg) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = json.error;
    throw err;
  }

  return json;
}

export async function validateTorboxApiKey(
  apiKey: string,
  cors?: CorsConfig,
): Promise<{ valid: boolean; networkError?: boolean; errorMessage?: string; email?: string; plan?: number }> {
  try {
    const res = await torboxFetch<{ email?: string; plan?: number }>(
      '/v1/api/user/me',
      { method: 'GET' },
      apiKey,
      cors,
    );
    return {
      valid: true,
      email: res.data?.email,
      plan: res.data?.plan,
    };
  } catch (err) {
    const e = err as Error & { isCorsOrNetwork?: boolean };
    return {
      valid: false,
      networkError: Boolean(e.isCorsOrNetwork),
      errorMessage: e.message,
    };
  }
}

export async function startTorboxDeviceAuth(
  cors?: CorsConfig,
): Promise<TorboxDeviceAuth> {
  const res = await torboxFetch<{
    device_code?: string;
    code?: string;
    verification_url?: string;
    friendly_verification_url?: string;
    interval?: number;
  }>('/v1/api/user/auth/device/start?app=Nuvio%20Web', { method: 'GET' }, undefined, cors);

  const d = res.data;
  if (!d?.device_code || !d?.code || !d?.verification_url) {
    throw new Error('Resposta inválida ao iniciar autenticação TorBox.');
  }

  return {
    deviceCode: d.device_code,
    userCode: d.code,
    verificationUrl: d.verification_url,
    friendlyVerificationUrl: d.friendly_verification_url || d.verification_url,
    intervalSeconds: Math.max(2, d.interval ?? 5),
  };
}

export async function redeemTorboxDeviceAuth(
  deviceCode: string,
  cors?: CorsConfig,
): Promise<{ status: 'authorized'; apiKey: string } | { status: 'pending' }> {
  try {
    const res = await torboxFetch<{ access_token?: string }>(
      '/v1/api/user/auth/device/token',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_code: deviceCode }),
      },
      undefined,
      cors,
    );

    if (res.data?.access_token) {
      return { status: 'authorized', apiKey: res.data.access_token };
    }
    return { status: 'pending' };
  } catch (err) {
    const e = err as Error & { status?: number; code?: string };
    if (
      e.status === 400 ||
      e.status === 404 ||
      /pending|waiting|not.*verified/i.test(e.message)
    ) {
      return { status: 'pending' };
    }
    throw err;
  }
}

export async function checkTorboxCachedHashes(
  apiKey: string,
  hashes: string[],
  cors?: CorsConfig,
): Promise<Record<string, TorboxCachedItem>> {
  const normalized = Array.from(
    new Set(hashes.map((h) => h.trim().toLowerCase()).filter(Boolean)),
  );
  if (normalized.length === 0 || !apiKey.trim()) return {};

  const chunks: string[][] = [];
  for (let i = 0; i < normalized.length; i += 80) {
    chunks.push(normalized.slice(i, i + 80));
  }

  const merged: Record<string, TorboxCachedItem> = {};

  for (const batch of chunks) {
    try {
      const res = await torboxFetch<Record<string, TorboxCachedItem>>(
        '/v1/api/torrents/checkcached?format=object',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hashes: batch }),
        },
        apiKey,
        cors,
      );

      const data = res.data ?? {};
      for (const [k, v] of Object.entries(data)) {
        if (v) merged[k.toLowerCase()] = v;
      }
      // Single-hash alias fallback
      if (batch.length === 1 && !merged[batch[0]]) {
        const firstVal = Object.values(data).find(Boolean);
        if (firstVal) merged[batch[0]] = firstVal;
      }
    } catch {
      // Ignore individual cache check failures gracefully
    }
  }

  return merged;
}

const VIDEO_EXT_REGEX = /\.(mp4|mkv|webm|mov|m4v|avi|ts)$/i;

export function selectBestTorrentFile(
  files: TorboxTorrentFile[],
  stream: StremioStream,
  season?: number,
  episode?: number,
): TorboxTorrentFile | undefined {
  if (files.length === 0) return undefined;
  if (files.length === 1) return files[0];

  const videoFiles = files.filter((f) => {
    const name = f.name || f.short_name || f.absolute_path || '';
    return VIDEO_EXT_REGEX.test(name) || f.mimetype?.startsWith('video/');
  });
  const pool = videoFiles.length > 0 ? videoFiles : files;

  // Match explicit fileIdx if valid (match by TorBox file id or array index)
  if (typeof stream.fileIdx === 'number') {
    const candidate = files.find((f) => f.id === stream.fileIdx) ?? files[stream.fileIdx];
    if (candidate) {
      const cname = candidate.name || candidate.short_name || candidate.absolute_path || '';
      if (VIDEO_EXT_REGEX.test(cname) || candidate.mimetype?.startsWith('video/') || pool.length === 0) {
        return candidate;
      }
    }
  }

  // Match expected filename if present
  const expectedFilename = stream.behaviorHints?.filename?.toLowerCase();
  if (expectedFilename) {
    const byName = pool.find((f) => {
      const candidateText = [f.name, f.short_name, f.absolute_path]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return candidateText.includes(expectedFilename);
    });
    if (byName) return byName;
  }

  // Match SxxExx for series (require non-digit after episode so E01 never matches E10/E11)
  if (season !== undefined && episode !== undefined) {
    const sPad = String(season).padStart(2, '0');
    const ePad = String(episode).padStart(2, '0');
    const epRegex = new RegExp(
      `(?:s0*${season}e0*${episode}(?=\\D|$)|\\b0*${season}x0*${episode}(?=\\D|$)|${sPad}x${ePad}(?=\\D|$))`,
      'i',
    );
    const byEp = pool.find((f) => {
      const candidateText = [f.name, f.short_name, f.absolute_path].filter(Boolean).join(' ');
      return epRegex.test(candidateText);
    });
    if (byEp) return byEp;
  }

  // Fallback to largest video file (avoids sample trailers)
  return [...pool].sort((a, b) => (b.size ?? 0) - (a.size ?? 0))[0];
}

export async function resolveTorboxTorrentStream(
  apiKey: string,
  stream: StremioStream,
  season?: number,
  episode?: number,
  cors?: CorsConfig,
): Promise<{ url: string; filename?: string; videoSize?: number }> {
  const magnet = buildMagnetUrl(stream);
  if (!magnet) {
    throw new Error('Stream sem infoHash válido.');
  }

  const form = new FormData();
  form.append('magnet', magnet);
  form.append('add_only_if_cached', 'true');
  form.append('allow_zip', 'false');

  let torrentId: number | undefined;
  try {
    const created = await torboxFetch<{ torrent_id?: number; id?: number }>(
      '/v1/api/torrents/createtorrent',
      {
        method: 'POST',
        body: form,
      },
      apiKey,
      cors,
    );
    torrentId = created.data?.torrent_id ?? created.data?.id;
  } catch (err) {
    const e = err as Error & { status?: number; code?: string };
    // Not cached yet -> add normally to user's TorBox cloud so it starts downloading
    if (e.status === 404 || /NOT_CACHED/i.test(e.message) || /NOT_CACHED/i.test(e.code ?? '')) {
      const queueForm = new FormData();
      queueForm.append('magnet', magnet);
      queueForm.append('add_only_if_cached', 'false');
      queueForm.append('allow_zip', 'false');
      await torboxFetch(
        '/v1/api/torrents/createtorrent',
        { method: 'POST', body: queueForm },
        apiKey,
        cors,
      );
      throw new Error(
        'Este torrent ainda não estava em cache no TorBox. Ele foi adicionado à sua conta TorBox para download — aguarde alguns instantes e tente reproduzir novamente.',
      );
    }
    throw err;
  }

  if (!torrentId) {
    throw new Error('TorBox não retornou o ID do torrent.');
  }

  const listRes = await torboxFetch<TorboxTorrentData | TorboxTorrentData[]>(
    `/v1/api/torrents/mylist?id=${encodeURIComponent(String(torrentId))}&bypass_cache=true`,
    { method: 'GET' },
    apiKey,
    cors,
  );

  const torrentObj = Array.isArray(listRes.data) ? listRes.data[0] : listRes.data;
  const files = torrentObj?.files ?? [];
  const picked = selectBestTorrentFile(files, stream, season, episode);
  if (!picked || picked.id === undefined) {
    throw new Error('Nenhum arquivo de vídeo encontrado dentro deste torrent no TorBox.');
  }

  const dlRes = await torboxFetch<string>(
    `/v1/api/torrents/requestdl?token=${encodeURIComponent(apiKey.trim())}&torrent_id=${encodeURIComponent(
      String(torrentId),
    )}&file_id=${encodeURIComponent(String(picked.id))}&zip_link=false&redirect=false&append_name=false`,
    { method: 'GET' },
    apiKey,
    cors,
  );

  if (!dlRes.data) {
    throw new Error('TorBox não retornou o link direto de reprodução.');
  }

  return {
    url: dlRes.data,
    filename: picked.name || picked.short_name || picked.absolute_path,
    videoSize: picked.size,
  };
}
