import type {
  InstalledAddon,
  LibraryItem,
  UserProfile,
  WatchHistoryItem,
  WatchedEpisodeMap,
} from '../types/app';
import type { StremioManifest } from '../types/stremio';
import { fetchManifest, normalizeManifestUrl, type CorsConfig } from './stremioClient';
import { CINEMETA_FALLBACK_MANIFEST, CINEMETA_URL, DEFAULT_AVATARS } from './storageService';

export const OFFICIAL_NUVIO_SUPABASE_URL = 'https://api.nuvio.tv';
export const OFFICIAL_NUVIO_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzgxNTIxMzQ2LCJleHAiOjE5MzkyMDEzNDZ9.tmQaj682pwzehpqlgCDMnySOqiUvpgRbrE43T4VJpDI';

const NUVIO_SESSION_KEY = 'nuvio_web_cloud_session_v1';

export interface NuvioCloudSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix ms
  user: {
    id: string;
    email: string;
  };
  backendUrl: string;
  anonKey: string;
}

export interface NuvioCloudProfileRow {
  id: string;
  user_id: string;
  profile_index: number;
  name: string;
  avatar_color_hex: string;
  uses_primary_addons: boolean;
  uses_primary_plugins: boolean;
  avatar_id: string | null;
  avatar_url?: string | null;
  pin_enabled?: boolean;
  pin_locked_until?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NuvioCloudAddonRow {
  id?: string;
  profile_id: number;
  url: string;
  name: string | null;
  enabled: boolean;
  sort_order: number;
}

export interface NuvioCloudLibraryRow {
  content_id: string;
  content_type: string;
  name: string;
  poster?: string | null;
  poster_shape?: string | null;
  background?: string | null;
  description?: string | null;
  release_info?: string | null;
  imdb_rating?: number | null;
  genres?: string[] | null;
  addon_base_url?: string | null;
  added_at?: number | null;
}

export interface NuvioCloudWatchProgressRow {
  content_id: string;
  content_type: string;
  video_id: string;
  season?: number | null;
  episode?: number | null;
  position: number; // ms
  duration: number; // ms
  last_watched: number; // ms
  progress_key: string;
}

export interface NuvioCloudWatchedItemRow {
  content_id: string;
  content_type: string;
  title?: string;
  season?: number | null;
  episode?: number | null;
  watched_at?: number;
}

export function loadStoredNuvioSession(): NuvioCloudSession | null {
  try {
    const raw = localStorage.getItem(NUVIO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NuvioCloudSession;
    if (!parsed?.accessToken || !parsed?.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredNuvioSession(session: NuvioCloudSession | null): void {
  try {
    if (session) {
      localStorage.setItem(NUVIO_SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(NUVIO_SESSION_KEY);
    }
  } catch {
    // Ignore storage error
  }
}

async function supabaseFetch<T>(
  baseUrl: string,
  anonKey: string,
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const res = await fetch(`${cleanBase}${path}`, {
    ...options,
    headers: {
      apikey: anonKey,
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });

  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = { message: text };
    }
  }

  if (!res.ok) {
    const errObj = json as { msg?: string; message?: string; error_description?: string; error?: string } | null;
    const msg =
      errObj?.error_description ||
      errObj?.msg ||
      errObj?.message ||
      errObj?.error ||
      `HTTP ${res.status}`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return json as T;
}

interface SupabaseAuthTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  user: {
    id: string;
    email?: string;
  };
}

export async function signInWithNuvioAccount(
  email: string,
  password: string,
  backendUrl = OFFICIAL_NUVIO_SUPABASE_URL,
  anonKey = OFFICIAL_NUVIO_SUPABASE_ANON_KEY,
): Promise<NuvioCloudSession> {
  const res = await supabaseFetch<SupabaseAuthTokenResponse>(
    backendUrl,
    anonKey,
    '/auth/v1/token?grant_type=password',
    {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    },
  );

  const session: NuvioCloudSession = {
    accessToken: res.access_token,
    refreshToken: res.refresh_token,
    expiresAt: Date.now() + (res.expires_in ?? 3600) * 1000 - 60_000,
    user: {
      id: res.user.id,
      email: res.user.email ?? email.trim(),
    },
    backendUrl: backendUrl.replace(/\/$/, ''),
    anonKey,
  };
  saveStoredNuvioSession(session);
  return session;
}

export async function signUpWithNuvioAccount(
  email: string,
  password: string,
  backendUrl = OFFICIAL_NUVIO_SUPABASE_URL,
  anonKey = OFFICIAL_NUVIO_SUPABASE_ANON_KEY,
): Promise<{ session: NuvioCloudSession | null; requiresEmailConfirmation: boolean }> {
  const res = await supabaseFetch<Partial<SupabaseAuthTokenResponse> & { id?: string; email?: string }>(
    backendUrl,
    anonKey,
    '/auth/v1/signup',
    {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    },
  );

  if (res.access_token && res.refresh_token && res.user?.id) {
    const session: NuvioCloudSession = {
      accessToken: res.access_token,
      refreshToken: res.refresh_token,
      expiresAt: Date.now() + (res.expires_in ?? 3600) * 1000 - 60_000,
      user: {
        id: res.user.id,
        email: res.user.email ?? email.trim(),
      },
      backendUrl: backendUrl.replace(/\/$/, ''),
      anonKey,
    };
    saveStoredNuvioSession(session);
    return { session, requiresEmailConfirmation: false };
  }

  return { session: null, requiresEmailConfirmation: true };
}

let inFlightRefreshPromise: Promise<NuvioCloudSession> | null = null;
let inFlightRefreshToken: string | null = null;
let sessionUpdateListener: ((session: NuvioCloudSession) => void) | null = null;

export function subscribeNuvioSessionUpdates(
  listener: ((session: NuvioCloudSession) => void) | null,
): void {
  sessionUpdateListener = listener;
}

export async function ensureFreshNuvioSession(
  session: NuvioCloudSession,
  force = false,
): Promise<NuvioCloudSession> {
  if (!force && Date.now() < session.expiresAt) {
    return session;
  }

  // Deduplicate concurrent refresh calls sharing the same refreshToken
  if (inFlightRefreshPromise && inFlightRefreshToken === session.refreshToken) {
    return inFlightRefreshPromise;
  }

  inFlightRefreshToken = session.refreshToken;
  inFlightRefreshPromise = (async () => {
    const res = await supabaseFetch<SupabaseAuthTokenResponse>(
      session.backendUrl,
      session.anonKey,
      '/auth/v1/token?grant_type=refresh_token',
      {
        method: 'POST',
        body: JSON.stringify({ refresh_token: session.refreshToken }),
      },
    );

    const updated: NuvioCloudSession = {
      ...session,
      accessToken: res.access_token,
      refreshToken: res.refresh_token || session.refreshToken,
      expiresAt: Date.now() + (res.expires_in ?? 3600) * 1000 - 60_000,
      user: {
        id: res.user?.id ?? session.user.id,
        email: res.user?.email ?? session.user.email,
      },
    };
    saveStoredNuvioSession(updated);
    sessionUpdateListener?.(updated);
    return updated;
  })().finally(() => {
    inFlightRefreshPromise = null;
    inFlightRefreshToken = null;
  });

  return inFlightRefreshPromise;
}

async function authedCall<T>(
  session: NuvioCloudSession,
  path: string,
  options: RequestInit = {},
): Promise<{ data: T; session: NuvioCloudSession }> {
  let fresh = await ensureFreshNuvioSession(session);
  try {
    const data = await supabaseFetch<T>(fresh.backendUrl, fresh.anonKey, path, {
      ...options,
      headers: {
        Authorization: `Bearer ${fresh.accessToken}`,
        ...(options.headers ?? {}),
      },
    });
    return { data, session: fresh };
  } catch (err) {
    const status = (err as { status?: number } | null)?.status;
    if (status === 401) {
      fresh = await ensureFreshNuvioSession(fresh, true);
      const data = await supabaseFetch<T>(fresh.backendUrl, fresh.anonKey, path, {
        ...options,
        headers: {
          Authorization: `Bearer ${fresh.accessToken}`,
          ...(options.headers ?? {}),
        },
      });
      return { data, session: fresh };
    }
    throw err;
  }
}

export async function pullCloudProfiles(session: NuvioCloudSession) {
  return authedCall<NuvioCloudProfileRow[]>(session, '/rest/v1/rpc/sync_pull_profiles', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function pushCloudProfiles(
  session: NuvioCloudSession,
  profiles: Array<{
    profile_index: number;
    name: string;
    avatar_color_hex?: string;
    uses_primary_addons?: boolean;
    uses_primary_plugins?: boolean;
    avatar_id?: string | null;
    avatar_url?: string | null;
  }>,
) {
  return authedCall<void>(session, '/rest/v1/rpc/sync_push_profiles', {
    method: 'POST',
    body: JSON.stringify({ p_profiles: profiles, p_client_max_profiles: 6 }),
  });
}

export async function deleteCloudProfile(session: NuvioCloudSession, profileIndex: number) {
  return authedCall<void>(session, '/rest/v1/rpc/sync_delete_profile_data', {
    method: 'POST',
    body: JSON.stringify({ p_profile_id: profileIndex }),
  });
}

export async function pullCloudAddons(
  session: NuvioCloudSession,
  profileIndex: number,
  cors?: CorsConfig,
  existingLocalAddons?: InstalledAddon[],
): Promise<{ addons: InstalledAddon[]; session: NuvioCloudSession }> {
  const { data: rows, session: nextSession } = await authedCall<NuvioCloudAddonRow[]>(
    session,
    `/rest/v1/addons?select=*&profile_id=eq.${profileIndex}&order=sort_order`,
  );

  const list = Array.isArray(rows) ? rows : [];

  const resolved = await Promise.all(
    list.map(async (row): Promise<InstalledAddon> => {
      let transportUrl = row.url;
      try {
        transportUrl = normalizeManifestUrl(row.url);
      } catch {
        // keep original url if normalization fails
      }

      const cachedLocal = existingLocalAddons?.find(
        (a) => a.transportUrl === transportUrl || a.transportUrl === row.url,
      );
      if (cachedLocal && cachedLocal.id !== cachedLocal.transportUrl) {
        return {
          ...cachedLocal,
          enabled: row.enabled,
        };
      }

      try {
        const fetched = await fetchManifest(transportUrl, cors);
        return {
          id: fetched.manifest.id,
          transportUrl: fetched.transportUrl,
          manifest: fetched.manifest,
          enabled: row.enabled,
          installedAt: Date.now(),
          isDefault: fetched.manifest.id === CINEMETA_FALLBACK_MANIFEST.id,
        };
      } catch {
        if (cachedLocal) {
          return {
            ...cachedLocal,
            enabled: row.enabled,
          };
        }
        const fallbackManifest: StremioManifest =
          transportUrl === CINEMETA_URL
            ? CINEMETA_FALLBACK_MANIFEST
            : {
                id: transportUrl,
                version: '1.0.0',
                name: row.name || transportUrl,
                types: ['movie', 'series'],
                resources: ['catalog', 'meta', 'stream', 'subtitles'],
              };
        return {
          id: fallbackManifest.id,
          transportUrl,
          manifest: fallbackManifest,
          enabled: row.enabled,
          installedAt: Date.now(),
          isDefault: transportUrl === CINEMETA_URL,
        };
      }
    }),
  );

  if (resolved.length === 0) {
    resolved.push({
      id: CINEMETA_FALLBACK_MANIFEST.id,
      transportUrl: CINEMETA_URL,
      manifest: CINEMETA_FALLBACK_MANIFEST,
      enabled: true,
      installedAt: Date.now(),
      isDefault: true,
    });
  }

  return { addons: resolved, session: nextSession };
}

export async function pushCloudAddons(
  session: NuvioCloudSession,
  profileIndex: number,
  addons: InstalledAddon[],
) {
  const payload = addons.map((a, idx) => ({
    url: a.transportUrl,
    name: a.manifest.name,
    enabled: a.enabled,
    sort_order: idx,
  }));
  return authedCall<void>(session, '/rest/v1/rpc/sync_push_addons', {
    method: 'POST',
    body: JSON.stringify({ p_profile_id: profileIndex, p_addons: payload }),
  });
}

export async function pullCloudLibrary(
  session: NuvioCloudSession,
  profileIndex: number,
): Promise<{ items: LibraryItem[]; session: NuvioCloudSession }> {
  const { data: rows, session: nextSession } = await authedCall<NuvioCloudLibraryRow[]>(
    session,
    '/rest/v1/rpc/sync_pull_library',
    {
      method: 'POST',
      body: JSON.stringify({ p_profile_id: profileIndex, p_limit: 500, p_offset: 0 }),
    },
  );

  const items: LibraryItem[] = (Array.isArray(rows) ? rows : []).map((r) => ({
    id: r.content_id,
    type: r.content_type,
    name: r.name || r.content_id,
    poster: r.poster ?? undefined,
    background: r.background ?? undefined,
    releaseInfo: r.release_info ?? undefined,
    imdbRating: r.imdb_rating !== null && r.imdb_rating !== undefined ? String(r.imdb_rating) : undefined,
    genres: Array.isArray(r.genres) ? r.genres : undefined,
    addedAt: Number(r.added_at) || Date.now(),
  }));

  return { items, session: nextSession };
}

export async function pushCloudLibraryItem(
  session: NuvioCloudSession,
  profileIndex: number,
  item: LibraryItem,
) {
  const payload = [
    {
      content_id: item.id,
      content_type: item.type,
      name: item.name,
      poster: item.poster ?? null,
      poster_shape: 'POSTER',
      background: item.background ?? null,
      release_info: item.releaseInfo ?? null,
      imdb_rating: item.imdbRating ? Number(item.imdbRating) : null,
      genres: item.genres ?? [],
      added_at: item.addedAt,
    },
  ];
  return authedCall<void>(session, '/rest/v1/rpc/sync_push_library', {
    method: 'POST',
    body: JSON.stringify({ p_profile_id: profileIndex, p_items: payload }),
  });
}

export async function deleteCloudLibraryItem(
  session: NuvioCloudSession,
  profileIndex: number,
  contentId: string,
  contentType: string,
) {
  return authedCall<void>(session, '/rest/v1/rpc/sync_delete_library_items', {
    method: 'POST',
    body: JSON.stringify({
      p_profile_id: profileIndex,
      p_keys: [{ content_id: contentId, content_type: contentType }],
    }),
  });
}

export async function pullCloudWatchProgress(
  session: NuvioCloudSession,
  profileIndex: number,
): Promise<{ history: WatchHistoryItem[]; session: NuvioCloudSession }> {
  const { data: rows, session: nextSession } = await authedCall<NuvioCloudWatchProgressRow[]>(
    session,
    '/rest/v1/rpc/sync_pull_watch_progress',
    {
      method: 'POST',
      body: JSON.stringify({ p_profile_id: profileIndex }),
    },
  );

  const history: WatchHistoryItem[] = (Array.isArray(rows) ? rows : [])
    .map((r) => {
      const currentTimeSec = Math.max(0, (Number(r.position) || 0) / 1000);
      const durationSec = Math.max(0, (Number(r.duration) || 0) / 1000);
      const progress =
        durationSec > 0
          ? Math.min(100, Math.max(0, Math.round((currentTimeSec / durationSec) * 100)))
          : 0;

      return {
        id: r.content_id,
        type: r.content_type,
        name: r.content_id, // Hydrated dynamically by ContinueWatchingCard via meta addon
        season: r.season ?? undefined,
        episode: r.episode ?? undefined,
        videoId: r.video_id || undefined,
        currentTime: currentTimeSec,
        duration: durationSec,
        progress,
        completed: progress >= 85,
        updatedAt: Number(r.last_watched) || Date.now(),
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);

  return { history, session: nextSession };
}

export async function pushCloudWatchProgress(
  session: NuvioCloudSession,
  profileIndex: number,
  item: WatchHistoryItem,
) {
  const progressKey =
    item.season !== undefined && item.episode !== undefined
      ? `${item.id}_s${item.season}e${item.episode}`
      : item.id;

  const entry = {
    content_id: item.id,
    content_type: item.type,
    video_id: item.videoId ?? item.id,
    season: item.season ?? null,
    episode: item.episode ?? null,
    position: Math.round(item.currentTime * 1000),
    duration: Math.round(item.duration * 1000),
    last_watched: item.updatedAt,
    progress_key: progressKey,
  };

  return authedCall<void>(session, '/rest/v1/rpc/sync_push_watch_progress', {
    method: 'POST',
    body: JSON.stringify({ p_profile_id: profileIndex, p_entries: [entry] }),
  });
}

export async function deleteCloudWatchProgress(
  session: NuvioCloudSession,
  profileIndex: number,
  item: WatchHistoryItem,
) {
  const progressKey =
    item.season !== undefined && item.episode !== undefined
      ? `${item.id}_s${item.season}e${item.episode}`
      : item.id;

  return authedCall<void>(session, '/rest/v1/rpc/sync_delete_watch_progress', {
    method: 'POST',
    body: JSON.stringify({ p_profile_id: profileIndex, p_keys: [progressKey] }),
  });
}

export async function pullCloudWatchedItems(
  session: NuvioCloudSession,
  profileIndex: number,
): Promise<{ watchedEpisodes: WatchedEpisodeMap; session: NuvioCloudSession }> {
  const { data: rows, session: nextSession } = await authedCall<NuvioCloudWatchedItemRow[]>(
    session,
    '/rest/v1/rpc/sync_pull_watched_items',
    {
      method: 'POST',
      body: JSON.stringify({ p_profile_id: profileIndex, p_page: 1, p_page_size: 10000 }),
    },
  );

  const watchedEpisodes: WatchedEpisodeMap = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row.season !== null && row.season !== undefined && row.episode !== null && row.episode !== undefined) {
      watchedEpisodes[`${row.content_id}:s${row.season}e${row.episode}`] = true;
      watchedEpisodes[`${row.content_id}:${row.content_id}:${row.season}:${row.episode}`] = true;
    } else if (row.content_id) {
      watchedEpisodes[`${row.content_id}:${row.content_id}`] = true;
    }
  }

  return { watchedEpisodes, session: nextSession };
}

export async function pushCloudWatchedItems(
  session: NuvioCloudSession,
  profileIndex: number,
  items: Array<{
    content_id: string;
    content_type: string;
    title?: string;
    season?: number;
    episode?: number;
    watched_at?: number;
  }>,
) {
  return authedCall<void>(session, '/rest/v1/rpc/sync_push_watched_items', {
    method: 'POST',
    body: JSON.stringify({
      p_profile_id: profileIndex,
      p_items: items.map((i) => ({
        content_id: i.content_id,
        content_type: i.content_type,
        title: i.title ?? '',
        season: i.season ?? null,
        episode: i.episode ?? null,
        watched_at: i.watched_at ?? Date.now(),
      })),
    }),
  });
}

export interface NuvioCloudCredentialRow {
  provider: string;
  credential_json: {
    api_key?: string;
    client_id?: string;
  };
  updated_at?: string;
}

export async function pullCloudProviderCredentials(
  session: NuvioCloudSession,
  profileIndex: number,
): Promise<{ torboxApiKey?: string; session: NuvioCloudSession }> {
  const { data: rows, session: nextSession } = await authedCall<NuvioCloudCredentialRow[]>(
    session,
    '/rest/v1/rpc/sync_pull_provider_credentials',
    {
      method: 'POST',
      body: JSON.stringify({ p_profile_id: profileIndex }),
    },
  );

  const torboxRow = (Array.isArray(rows) ? rows : []).find(
    (r) => r.provider === 'debrid:torbox',
  );

  return {
    torboxApiKey: torboxRow?.credential_json?.api_key?.trim() || undefined,
    session: nextSession,
  };
}

export async function pushCloudTorboxCredential(
  session: NuvioCloudSession,
  profileIndex: number,
  apiKey: string,
) {
  return authedCall<void>(session, '/rest/v1/rpc/sync_push_provider_credentials', {
    method: 'POST',
    body: JSON.stringify({
      p_profile_id: profileIndex,
      p_credentials: [
        {
          provider: 'debrid:torbox',
          credential_json: { api_key: apiKey.trim() },
        },
      ],
      p_origin_client_id: 'nuvio-web-spa',
    }),
  });
}

export async function deleteCloudTorboxCredential(
  session: NuvioCloudSession,
  profileIndex: number,
) {
  return authedCall<void>(session, '/rest/v1/rpc/sync_delete_provider_credentials', {
    method: 'POST',
    body: JSON.stringify({
      p_profile_id: profileIndex,
      p_provider: 'debrid:torbox',
      p_origin_client_id: 'nuvio-web-spa',
    }),
  });
}

export async function verifyCloudProfilePin(
  session: NuvioCloudSession,
  profileIndex: number,
  pin: string,
): Promise<{ unlocked: boolean; retryAfterSeconds: number; session: NuvioCloudSession }> {
  const { data, session: nextSession } = await authedCall<
    | Array<{ unlocked: boolean; retry_after_seconds: number }>
    | { unlocked: boolean; retry_after_seconds: number }
  >(session, '/rest/v1/rpc/verify_profile_pin', {
    method: 'POST',
    body: JSON.stringify({ p_profile_id: profileIndex, p_pin: pin }),
  });

  const row = Array.isArray(data) ? data[0] : data;
  return {
    unlocked: Boolean(row?.unlocked),
    retryAfterSeconds: Number(row?.retry_after_seconds ?? 0),
    session: nextSession,
  };
}

export async function setCloudProfilePin(
  session: NuvioCloudSession,
  profileIndex: number,
  pin: string,
  currentPin?: string,
) {
  return authedCall<void>(session, '/rest/v1/rpc/set_profile_pin', {
    method: 'POST',
    body: JSON.stringify({
      p_profile_id: profileIndex,
      p_pin: pin,
      p_current_pin: currentPin ?? null,
    }),
  });
}

export async function clearCloudProfilePin(
  session: NuvioCloudSession,
  profileIndex: number,
  currentPin?: string,
) {
  return authedCall<void>(session, '/rest/v1/rpc/clear_profile_pin', {
    method: 'POST',
    body: JSON.stringify({
      p_profile_id: profileIndex,
      p_current_pin: currentPin ?? null,
    }),
  });
}

export async function clearCloudProfilePinWithPassword(
  session: NuvioCloudSession,
  profileIndex: number,
  accountPassword: string,
) {
  return authedCall<void>(session, '/rest/v1/rpc/clear_profile_pin_with_account_password', {
    method: 'POST',
    body: JSON.stringify({
      p_profile_id: profileIndex,
      p_account_password: accountPassword,
    }),
  });
}

export function mapCloudProfileToUserProfile(row: NuvioCloudProfileRow, idx: number): UserProfile {
  const fallbackAvatar = DEFAULT_AVATARS[idx % DEFAULT_AVATARS.length];
  return {
    id: `nuvio-cloud-${row.profile_index}`,
    cloudProfileIndex: row.profile_index,
    usesPrimaryAddons: row.uses_primary_addons,
    avatarHex: row.avatar_color_hex,
    avatarUrl: row.avatar_url ?? undefined,
    pinEnabled: Boolean(row.pin_enabled),
    pinLockedUntil: row.pin_locked_until ?? null,
    name: row.name || `Perfil ${row.profile_index}`,
    avatarColor: fallbackAvatar.color,
    avatarEmoji: fallbackAvatar.emoji,
    createdAt: Date.parse(row.created_at) || Date.now(),
  };
}
