import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';
import type {
  InstalledAddon,
  NuvioBackupPayload,
  ProfileData,
  ProfileSettings,
  UserProfile,
} from '../types/app';
import type { StremioManifest } from '../types/stremio';

const PROFILES_KEY = 'nuvio_web_profiles_v1';
const ACTIVE_PROFILE_KEY = 'nuvio_web_active_profile_v1';
const PROFILE_DATA_PREFIX = 'nuvio_web_profile_data_v1_';

export const CINEMETA_URL = 'https://v3-cinemeta.strem.io/manifest.json';

export const CINEMETA_FALLBACK_MANIFEST: StremioManifest = {
  id: 'com.linvo.cinemeta',
  version: '3.0.13',
  name: 'Cinemeta',
  description: 'The official addon for movie and series catalogs & metadata',
  types: ['movie', 'series'],
  resources: ['catalog', 'meta'],
  idPrefixes: ['tt'],
  catalogs: [
    { type: 'movie', id: 'top', name: 'Popular', extra: [{ name: 'genre' }, { name: 'search' }, { name: 'skip' }] },
    { type: 'series', id: 'top', name: 'Popular', extra: [{ name: 'genre' }, { name: 'search' }, { name: 'skip' }] },
    { type: 'movie', id: 'year', name: 'New', extra: [{ name: 'genre' }, { name: 'skip' }] },
    { type: 'series', id: 'year', name: 'New', extra: [{ name: 'genre' }, { name: 'skip' }] },
    { type: 'movie', id: 'imdbRating', name: 'Featured', extra: [{ name: 'genre' }, { name: 'skip' }] },
    { type: 'series', id: 'imdbRating', name: 'Featured', extra: [{ name: 'genre' }, { name: 'skip' }] },
  ],
};

export function createDefaultSettings(): ProfileSettings {
  return {
    corsProxyEnabled: false,
    corsProxyUrl: '',
    torrentServerEnabled: false,
    torrentServerUrl: 'http://127.0.0.1:11470',
    torboxApiKey: '',
    autoPlayNextEpisode: true,
    defaultPlaybackRate: 1,
    preferredAudioLanguage: 'PT-BR',
    preferredQuality: 'auto',
    autoSubtitleLanguage: 'pob',
    subtitleSettings: {
      fontSize: 24,
      textColor: '#FFFFFF',
      backgroundColor: '#000000',
      backgroundOpacity: 0.65,
      delayMs: 0,
      edgeStyle: 'shadow',
    },
  };
}

export function createDefaultAddon(): InstalledAddon {
  return {
    id: CINEMETA_FALLBACK_MANIFEST.id,
    transportUrl: CINEMETA_URL,
    manifest: CINEMETA_FALLBACK_MANIFEST,
    enabled: true,
    installedAt: Date.now(),
    isDefault: true,
  };
}

export function createDefaultProfileData(): ProfileData {
  return {
    addons: [createDefaultAddon()],
    history: [],
    watchedEpisodes: {},
    library: [],
    settings: createDefaultSettings(),
  };
}

export const DEFAULT_AVATARS = [
  { color: 'from-violet-600 to-indigo-600', emoji: '🎬' },
  { color: 'from-cyan-500 to-blue-600', emoji: '🚀' },
  { color: 'from-rose-500 to-pink-600', emoji: '🍿' },
  { color: 'from-amber-500 to-orange-600', emoji: '⚡' },
  { color: 'from-emerald-500 to-teal-600', emoji: '🌌' },
  { color: 'from-fuchsia-500 to-purple-600', emoji: '🎧' },
];

export async function readFromStorage<T>(key: string): Promise<T | null> {
  try {
    const idbVal = await idbGet<T>(key);
    if (idbVal !== undefined) return idbVal;
  } catch {
    // IndexedDB may be unavailable in restricted contexts; fall back to localStorage
  }

  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function writeToStorage<T>(key: string, value: T): Promise<void> {
  let idbOk = false;
  try {
    await idbSet(key, value);
    idbOk = true;
  } catch {
    // Delete any stale IDB record so readFromStorage falls back to the newer localStorage value
    try {
      await idbDel(key);
    } catch {
      // Ignore cleanup failure
    }
  }

  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    if (!idbOk) {
      throw err;
    }
  }
}

export async function loadAllProfiles(): Promise<UserProfile[]> {
  const stored = await readFromStorage<UserProfile[]>(PROFILES_KEY);
  if (stored && stored.length > 0) return stored;

  const initialProfile: UserProfile = {
    id: 'profile-main',
    name: 'Principal',
    avatarColor: DEFAULT_AVATARS[0].color,
    avatarEmoji: DEFAULT_AVATARS[0].emoji,
    createdAt: Date.now(),
  };
  await writeToStorage(PROFILES_KEY, [initialProfile]);
  await writeToStorage(`${PROFILE_DATA_PREFIX}${initialProfile.id}`, createDefaultProfileData());
  return [initialProfile];
}

export async function saveAllProfiles(profiles: UserProfile[]): Promise<void> {
  await writeToStorage(PROFILES_KEY, profiles);
}

export function getStoredActiveProfileId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROFILE_KEY);
  } catch {
    return null;
  }
}

export function setStoredActiveProfileId(profileId: string | null): void {
  try {
    if (profileId) {
      localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
    } else {
      localStorage.removeItem(ACTIVE_PROFILE_KEY);
    }
  } catch {
    // Ignore storage error
  }
}

export async function loadProfileData(profileId: string, readOnly = false): Promise<ProfileData> {
  const data = await readFromStorage<ProfileData>(`${PROFILE_DATA_PREFIX}${profileId}`);
  if (!data) {
    const fresh = createDefaultProfileData();
    if (!readOnly) {
      await saveProfileData(profileId, fresh);
    }
    return fresh;
  }

  const defaults = createDefaultProfileData();
  return {
    addons: Array.isArray(data.addons) ? data.addons : defaults.addons,
    history: Array.isArray(data.history) ? data.history : [],
    watchedEpisodes: data.watchedEpisodes ?? {},
    library: Array.isArray(data.library) ? data.library : [],
    settings: {
      ...defaults.settings,
      ...(data.settings ?? {}),
      subtitleSettings: {
        ...defaults.settings.subtitleSettings,
        ...(data.settings?.subtitleSettings ?? {}),
      },
    },
  };
}

export async function saveProfileData(profileId: string, data: ProfileData): Promise<void> {
  await writeToStorage(`${PROFILE_DATA_PREFIX}${profileId}`, data);
}

export async function deleteProfileData(profileId: string): Promise<void> {
  const key = `${PROFILE_DATA_PREFIX}${profileId}`;
  try {
    await idbDel(key);
  } catch {
    // Ignore IDB deletion error
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore localStorage deletion error
  }
}

export async function buildBackupPayload(
  profiles: UserProfile[],
  activeProfileId: string | null,
): Promise<NuvioBackupPayload> {
  const profileData: Record<string, ProfileData> = {};
  for (const profile of profiles) {
    profileData[profile.id] = await loadProfileData(profile.id, true);
  }
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    activeProfileId,
    profiles,
    profileData,
  };
}

export async function restoreBackupPayload(payload: NuvioBackupPayload): Promise<{
  profiles: UserProfile[];
  activeProfileId: string | null;
}> {
  if (!payload || payload.version !== 1 || !Array.isArray(payload.profiles) || !payload.profileData) {
    throw new Error('Arquivo de backup inválido ou incompatível.');
  }
  if (payload.profiles.length === 0) {
    throw new Error('O backup não contém nenhum perfil.');
  }

  await saveAllProfiles(payload.profiles);
  for (const profile of payload.profiles) {
    const data = payload.profileData[profile.id] ?? createDefaultProfileData();
    await saveProfileData(profile.id, data);
  }

  const validActiveId = payload.profiles.some((p) => p.id === payload.activeProfileId)
    ? payload.activeProfileId
    : payload.profiles[0].id;

  setStoredActiveProfileId(validActiveId);
  return {
    profiles: payload.profiles,
    activeProfileId: validActiveId,
  };
}
