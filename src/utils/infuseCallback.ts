export interface PendingInfuseLaunch {
  profileId?: string;
  metaId: string;
  type: string;
  name: string;
  poster?: string;
  background?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  videoId?: string;
  streamUrl: string;
  streamName?: string;
  knownDuration?: number;
  runtimeSeconds?: number;
  launchedAt: number;
}

export interface InfuseCallbackResult {
  profileId?: string;
  metaId: string;
  type: string;
  name: string;
  poster?: string;
  background?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  videoId?: string;
  streamUrl: string;
  streamName?: string;
  position: number;
  duration: number;
  completed?: boolean;
}

const STORAGE_KEY = 'nuvio_pending_infuse_v1';

export function parseRuntimeSeconds(runtime?: string): number | undefined {
  if (!runtime) return undefined;
  const hourMatch = runtime.match(/(\d+)\s*h/i);
  const minMatch = runtime.match(/(\d+)\s*m/i);
  if (hourMatch || minMatch) {
    const hours = hourMatch ? Number(hourMatch[1]) : 0;
    const mins = minMatch ? Number(minMatch[1]) : 0;
    const total = hours * 3600 + mins * 60;
    return total > 0 ? total : undefined;
  }
  const plain = Number.parseInt(runtime, 10);
  return Number.isFinite(plain) && plain > 0 ? plain * 60 : undefined;
}

export function prepareInfuseCallback(
  payload: Omit<PendingInfuseLaunch, 'launchedAt'>,
): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const stored: PendingInfuseLaunch = {
      ...payload,
      launchedAt: Date.now(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Ignore storage quota errors
  }

  const cbUrl = new URL(window.location.origin + window.location.pathname);
  cbUrl.searchParams.set('nuvio_cb', 'infuse');
  cbUrl.searchParams.set('type', payload.type);
  cbUrl.searchParams.set('id', payload.metaId);
  if (payload.season !== undefined) cbUrl.searchParams.set('s', String(payload.season));
  if (payload.episode !== undefined) cbUrl.searchParams.set('e', String(payload.episode));
  if (payload.videoId) cbUrl.searchParams.set('vid', payload.videoId);
  if (payload.knownDuration && payload.knownDuration > 0) {
    cbUrl.searchParams.set('dur', String(Math.round(payload.knownDuration)));
  }
  return cbUrl.toString();
}

export function consumeInfuseCallbackFromLocation(): InfuseCallbackResult | null {
  if (typeof window === 'undefined') return null;
  const rawSearch = window.location.search;
  if (!rawSearch || !rawSearch.includes('nuvio_cb=infuse')) return null;

  const normalizedSearch = rawSearch
    .slice(1)
    .replace(/\?(?=(?:lastPlayedUrl|position|playbackStatus)=)/g, '&');
  const params = new URLSearchParams(normalizedSearch);
  const rawPosStr = params.get('position');
  const rawPos = rawPosStr !== null && rawPosStr.trim() !== '' ? Number(rawPosStr) : Number.NaN;
  const type = params.get('type') || 'movie';
  const metaId = params.get('id') || '';
  const seasonParam = params.get('s');
  const episodeParam = params.get('e');
  const videoIdParam = params.get('vid') || undefined;
  const durStr = params.get('dur');
  const durParam = durStr !== null && durStr.trim() !== '' ? Number(durStr) : Number.NaN;
  const lastPlayedUrl = params.get('lastPlayedUrl') || undefined;

  let pending: PendingInfuseLaunch | null = null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PendingInfuseLaunch;
      const sameSeason = seasonParam === null || String(parsed.season ?? '') === seasonParam;
      const sameEpisode = episodeParam === null || String(parsed.episode ?? '') === episodeParam;
      if (
        parsed &&
        parsed.metaId === metaId &&
        (!parsed.type || parsed.type === type) &&
        sameSeason &&
        sameEpisode &&
        Date.now() - parsed.launchedAt < 24 * 3600 * 1000
      ) {
        pending = parsed;
      }
    }
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage read errors
  }

  // Clean callback params from browser URL bar cleanly
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  } catch {
    // Ignore history error
  }

  if (!metaId || !Number.isFinite(rawPos) || rawPos < 0) {
    return null;
  }

  const season = seasonParam !== null ? Number(seasonParam) : pending?.season;
  const episode = episodeParam !== null ? Number(episodeParam) : pending?.episode;

  const exactDuration =
    Number.isFinite(durParam) && durParam > 0
      ? durParam
      : pending?.knownDuration && pending.knownDuration > 0
        ? pending.knownDuration
        : undefined;

  const estimatedDuration =
    exactDuration ??
    pending?.runtimeSeconds ??
    Math.max(rawPos * 2, type === 'series' ? 2700 : 5400);

  const completed = exactDuration ? rawPos / exactDuration >= 0.85 : false;

  return {
    profileId: pending?.profileId,
    metaId,
    type,
    name: pending?.name || metaId,
    poster: pending?.poster,
    background: pending?.background,
    season: Number.isFinite(season) ? season : undefined,
    episode: Number.isFinite(episode) ? episode : undefined,
    episodeTitle: pending?.episodeTitle,
    videoId: videoIdParam ?? pending?.videoId,
    streamUrl: lastPlayedUrl || pending?.streamUrl || '',
    streamName: pending?.streamName,
    position: Math.round(rawPos),
    duration: Math.round(estimatedDuration),
    completed,
  };
}
