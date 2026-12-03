import { create } from 'zustand';
import type {
  InstalledAddon,
  LibraryItem,
  NuvioBackupPayload,
  ProfileData,
  ProfileSettings,
  SubtitleSettings,
  UserProfile,
  WatchHistoryItem,
} from '../types/app';
import type { StremioManifest } from '../types/stremio';
import {
  buildBackupPayload,
  createDefaultProfileData,
  createDefaultSettings,
  DEFAULT_AVATARS,
  deleteProfileData,
  getStoredActiveProfileId,
  loadAllProfiles,
  loadProfileData,
  restoreBackupPayload,
  saveAllProfiles,
  saveProfileData,
  setStoredActiveProfileId,
} from '../services/storageService';
import { fetchManifest } from '../services/stremioClient';
import {
  clearCloudProfilePin,
  clearCloudProfilePinWithPassword,
  deleteCloudLibraryItem,
  deleteCloudProfile,
  deleteCloudTorboxCredential,
  deleteCloudWatchProgress,
  ensureFreshNuvioSession,
  loadStoredNuvioSession,
  mapCloudProfileToUserProfile,
  OFFICIAL_NUVIO_SUPABASE_ANON_KEY,
  OFFICIAL_NUVIO_SUPABASE_URL,
  pullCloudAddons,
  pullCloudLibrary,
  pullCloudProfiles,
  pullCloudProviderCredentials,
  pullCloudWatchedItems,
  pullCloudWatchProgress,
  pushCloudAddons,
  pushCloudLibraryItem,
  pushCloudProfiles,
  pushCloudTorboxCredential,
  pushCloudWatchedItems,
  pushCloudWatchProgress,
  saveStoredNuvioSession,
  setCloudProfilePin,
  signInWithNuvioAccount,
  signUpWithNuvioAccount,
  subscribeNuvioSessionUpdates,
  verifyCloudProfilePin,
  type NuvioCloudSession,
} from '../services/nuvioSyncService';

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface AppState {
  initialized: boolean;
  profiles: UserProfile[];
  activeProfileId: string | null;
  profileSelectedThisSession: boolean;
  profileData: ProfileData;
  sidebarCollapsed: boolean;
  toasts: ToastMessage[];
  failedStreamUrls: Record<string, string>;

  // Nuvio Cloud Auth & Sync
  nuvioSession: NuvioCloudSession | null;
  cloudSyncing: boolean;
  lastSyncedAt: number | null;

  init: () => Promise<void>;
  selectProfile: (profileId: string, pin?: string) => Promise<void>;
  setProfilePin: (profileId: string, newPin: string, currentPin?: string) => Promise<void>;
  removeProfilePin: (profileId: string, currentPin?: string) => Promise<void>;
  unlockProfileWithAccountPassword: (profileId: string, accountPassword: string) => Promise<void>;
  createProfile: (name: string, avatarIndex?: number) => Promise<UserProfile>;
  updateProfile: (
    profileId: string,
    updates: Partial<Pick<UserProfile, 'name' | 'avatarColor' | 'avatarEmoji'>>,
  ) => Promise<void>;
  deleteProfile: (profileId: string) => Promise<void>;
  switchProfileScreen: () => void;

  // Cloud Account Actions
  loginNuvio: (
    email: string,
    password: string,
    backendUrl?: string,
    anonKey?: string,
  ) => Promise<void>;
  registerNuvio: (
    email: string,
    password: string,
    backendUrl?: string,
    anonKey?: string,
  ) => Promise<{ requiresEmailConfirmation: boolean }>;
  logoutNuvio: () => Promise<void>;
  syncCurrentProfileFromCloud: () => Promise<void>;

  toggleSidebar: () => void;
  pushToast: (message: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;

  // Addons
  installAddon: (rawUrl: string) => Promise<InstalledAddon>;
  installAddonFromManifest: (transportUrl: string, manifest: StremioManifest) => Promise<InstalledAddon>;
  toggleAddon: (addonId: string) => Promise<void>;
  removeAddon: (addonId: string) => Promise<void>;
  moveAddon: (addonId: string, direction: 'up' | 'down') => Promise<void>;

  // History & Watched
  upsertWatchHistory: (item: Omit<WatchHistoryItem, 'updatedAt' | 'progress'>) => Promise<void>;
  removeWatchHistory: (id: string, season?: number, episode?: number) => Promise<void>;
  toggleEpisodeWatched: (
    metaId: string,
    videoId: string,
    forcedState?: boolean,
    metaInfo?: { type?: string; title?: string; season?: number; episode?: number },
  ) => Promise<void>;
  markSeasonWatched: (
    metaId: string,
    episodes: Array<{ id: string; season?: number; episode?: number; title?: string }>,
    watched: boolean,
  ) => Promise<void>;

  // Library / Favorites
  toggleLibraryItem: (item: Omit<LibraryItem, 'addedAt'>) => Promise<boolean>;

  // Settings & Backup
  updateSettings: (partial: Partial<ProfileSettings>) => Promise<void>;
  updateSubtitleSettings: (partial: Partial<SubtitleSettings>) => Promise<void>;
  exportBackup: () => Promise<NuvioBackupPayload>;
  importBackup: (payload: NuvioBackupPayload) => Promise<void>;

  // Session stream diagnostics
  markStreamFailed: (url: string, reason: string) => void;
  clearFailedStream: (url: string) => void;
}

let initPromise: Promise<void> | null = null;
let syncEpoch = 0;
let addonsMutationSeq = 0;
let libraryMutationSeq = 0;
let watchedMutationSeq = 0;
let settingsMutationSeq = 0;

function persistCurrentProfileData(state: AppState, nextData: ProfileData): void {
  if (!state.activeProfileId) return;
  void saveProfileData(state.activeProfileId, nextData);
}

function getActiveCloudProfileIndex(state: AppState): number | null {
  if (!state.nuvioSession) return null;
  const active = state.profiles.find((p) => p.id === state.activeProfileId);
  return active?.cloudProfileIndex ?? null;
}

function getActiveCloudAddonProfileIndex(state: AppState): number | null {
  if (!state.nuvioSession) return null;
  const active = state.profiles.find((p) => p.id === state.activeProfileId);
  if (!active?.cloudProfileIndex) return null;
  return active.usesPrimaryAddons && active.cloudProfileIndex > 1 ? 1 : active.cloudProfileIndex;
}

function runCloudPush<T>(
  get: () => AppState,
  set: (partial: Partial<AppState>) => void,
  task: (session: NuvioCloudSession) => Promise<{ data?: T; session: NuvioCloudSession }>,
): void {
  const session = get().nuvioSession;
  if (!session) return;
  const expectedUserId = session.user.id;
  void task(session)
    .then((res) => {
      const current = get();
      if (current.nuvioSession && current.nuvioSession.user.id === expectedUserId) {
        set({ nuvioSession: res.session });
      }
    })
    .catch(() => {});
}

async function hashLocalPin(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(`nuvio_local_pin_v1:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  profiles: [],
  activeProfileId: null,
  profileSelectedThisSession: false,
  profileData: createDefaultProfileData(),
  sidebarCollapsed: false,
  toasts: [],
  failedStreamUrls: {},
  nuvioSession: null,
  cloudSyncing: false,
  lastSyncedAt: null,

  init: async () => {
    if (get().initialized) return;
    if (initPromise) return initPromise;

    subscribeNuvioSessionUpdates((updated) => {
      const current = get();
      if (current.nuvioSession && current.nuvioSession.user.id === updated.user.id) {
        set({ nuvioSession: updated });
      }
    });

    initPromise = (async () => {
      const storedSession = loadStoredNuvioSession();
      const cachedProfiles = await loadAllProfiles();
      const storedActiveId = getStoredActiveProfileId();

      if (storedSession) {
        const hasCachedCloudProfiles = cachedProfiles.some(
          (p) => p.cloudProfileIndex !== undefined,
        );

        if (hasCachedCloudProfiles) {
          const matchedActive = storedActiveId
            ? cachedProfiles.find((p) => p.id === storedActiveId)
            : undefined;
          const active = matchedActive ?? cachedProfiles[0];
          const localCached = await loadProfileData(active.id);
          const shouldAutoEnter = Boolean(matchedActive) && !active.pinEnabled;

          set({
            initialized: true,
            nuvioSession: storedSession,
            profiles: cachedProfiles,
            activeProfileId: active.id,
            profileSelectedThisSession: shouldAutoEnter,
            profileData: localCached,
          });

          void (async () => {
            try {
              const freshSession = await ensureFreshNuvioSession(storedSession);
              const { data: cloudRows, session: s1 } = await pullCloudProfiles(freshSession);
              if (Array.isArray(cloudRows) && cloudRows.length > 0) {
                const mappedProfiles = cloudRows
                  .sort((a, b) => a.profile_index - b.profile_index)
                  .map(mapCloudProfileToUserProfile);
                await saveAllProfiles(mappedProfiles);
                const latestState = get();
                if (
                  latestState.nuvioSession &&
                  latestState.nuvioSession.user.id === s1.user.id
                ) {
                  set({
                    nuvioSession: s1,
                    profiles: mappedProfiles,
                  });
                }
              }
              if (shouldAutoEnter) {
                await get().syncCurrentProfileFromCloud();
              }
            } catch {
              // Keep cached state if offline or token expired
            }
          })();
          return;
        }

        try {
          const freshSession = await ensureFreshNuvioSession(storedSession);
          const { data: cloudRows, session: s1 } = await pullCloudProfiles(freshSession);
          if (Array.isArray(cloudRows) && cloudRows.length > 0) {
            const mappedProfiles = cloudRows
              .sort((a, b) => a.profile_index - b.profile_index)
              .map(mapCloudProfileToUserProfile);
            await saveAllProfiles(mappedProfiles);
            const matchedActive = storedActiveId
              ? mappedProfiles.find((p) => p.id === storedActiveId)
              : undefined;
            const active = matchedActive ?? mappedProfiles[0];
            const localCached = await loadProfileData(active.id);

            const shouldAutoEnter = Boolean(matchedActive) && !active.pinEnabled;

            set({
              initialized: true,
              nuvioSession: s1,
              profiles: mappedProfiles,
              activeProfileId: active.id,
              profileSelectedThisSession: shouldAutoEnter,
              profileData: localCached,
            });

            if (shouldAutoEnter) {
              void get().syncCurrentProfileFromCloud();
            }
            return;
          }
        } catch {
          // Fall back to local profiles if offline or token expired
        }
      }

      const matchedLocal = storedActiveId
        ? cachedProfiles.find((p) => p.id === storedActiveId)
        : undefined;
      const activeProfile = matchedLocal ?? cachedProfiles[0];
      const data = await loadProfileData(activeProfile.id);

      set({
        initialized: true,
        nuvioSession: null,
        profiles: cachedProfiles,
        activeProfileId: activeProfile.id,
        profileSelectedThisSession:
          cachedProfiles.length === 1 && Boolean(matchedLocal) && !activeProfile.pinEnabled,
        profileData: data,
      });
    })().finally(() => {
      initPromise = null;
    });

    return initPromise;
  },

  loginNuvio: async (
    email,
    password,
    backendUrl = OFFICIAL_NUVIO_SUPABASE_URL,
    anonKey = OFFICIAL_NUVIO_SUPABASE_ANON_KEY,
  ) => {
    set({ cloudSyncing: true });
    try {
      const session = await signInWithNuvioAccount(email, password, backendUrl, anonKey);
      const { data: cloudRows, session: nextSession } = await pullCloudProfiles(session);
      const mapped = (Array.isArray(cloudRows) ? cloudRows : [])
        .sort((a, b) => a.profile_index - b.profile_index)
        .map(mapCloudProfileToUserProfile);

      if (mapped.length === 0) {
        // Create primary profile if account has none yet
        await pushCloudProfiles(nextSession, [
          { profile_index: 1, name: 'Principal', avatar_color_hex: '#8B5CF6' },
        ]);
        const { data: retryRows, session: s2 } = await pullCloudProfiles(nextSession);
        const retryMapped = (retryRows ?? []).map(mapCloudProfileToUserProfile);
        await saveAllProfiles(retryMapped);
        setStoredActiveProfileId(null);
        set({
          nuvioSession: s2,
          profiles: retryMapped,
          activeProfileId: retryMapped[0]?.id ?? null,
          profileSelectedThisSession: false,
          cloudSyncing: false,
        });
        return;
      }

      await saveAllProfiles(mapped);
      setStoredActiveProfileId(null);
      set({
        nuvioSession: nextSession,
        profiles: mapped,
        activeProfileId: mapped[0].id,
        profileSelectedThisSession: false,
        cloudSyncing: false,
      });
    } catch (err) {
      set({ cloudSyncing: false });
      throw err;
    }
  },

  registerNuvio: async (
    email,
    password,
    backendUrl = OFFICIAL_NUVIO_SUPABASE_URL,
    anonKey = OFFICIAL_NUVIO_SUPABASE_ANON_KEY,
  ) => {
    const { session, requiresEmailConfirmation } = await signUpWithNuvioAccount(
      email,
      password,
      backendUrl,
      anonKey,
    );

    if (session) {
      await get().loginNuvio(email, password, backendUrl, anonKey);
    }

    return { requiresEmailConfirmation };
  },

  logoutNuvio: async () => {
    ++syncEpoch;
    saveStoredNuvioSession(null);
    setStoredActiveProfileId(null);
    const localProfiles = await loadAllProfiles();
    const first = localProfiles[0];
    const data = await loadProfileData(first.id);
    set({
      nuvioSession: null,
      profiles: localProfiles,
      activeProfileId: first.id,
      profileSelectedThisSession: false,
      profileData: data,
      cloudSyncing: false,
      lastSyncedAt: null,
    });
  },

  syncCurrentProfileFromCloud: async () => {
    const state = get();
    const session = state.nuvioSession;
    const activeProfile = state.profiles.find((p) => p.id === state.activeProfileId);
    if (!session || !activeProfile?.cloudProfileIndex) return;

    const myEpoch = ++syncEpoch;
    const targetProfileId = activeProfile.id;
    const expectedUserId = session.user.id;
    const startAddonsSeq = addonsMutationSeq;
    const startLibSeq = libraryMutationSeq;
    const startWatchedSeq = watchedMutationSeq;
    const startSettingsSeq = settingsMutationSeq;

    const pIdx = activeProfile.cloudProfileIndex;
    const addonProfileIdx =
      activeProfile.usesPrimaryAddons && pIdx > 1 ? 1 : pIdx;

    set({ cloudSyncing: true });
    try {
      const existingLocal = await loadProfileData(targetProfileId);
      const localCors = {
        enabled: existingLocal.settings?.corsProxyEnabled ?? false,
        proxyUrl: existingLocal.settings?.corsProxyUrl ?? '',
      };

      const [addonsRes, libRes, progressRes, watchedRes, credsRes] = await Promise.all([
        pullCloudAddons(session, addonProfileIdx, localCors, existingLocal.addons),
        pullCloudLibrary(session, pIdx),
        pullCloudWatchProgress(session, pIdx),
        pullCloudWatchedItems(session, pIdx),
        pullCloudProviderCredentials(session, pIdx).catch(() => ({
          torboxApiKey: undefined,
          session,
        })),
      ]);

      const currentAfterFetch = get();
      if (
        syncEpoch !== myEpoch ||
        currentAfterFetch.activeProfileId !== targetProfileId ||
        !currentAfterFetch.nuvioSession ||
        currentAfterFetch.nuvioSession.user.id !== expectedUserId
      ) {
        if (syncEpoch === myEpoch) set({ cloudSyncing: false });
        return;
      }

      const latestLocal = currentAfterFetch.profileData;
      const historyMap = new Map<string, WatchHistoryItem>();
      const makeKey = (h: WatchHistoryItem) =>
        h.type === 'series' && h.season !== undefined && h.episode !== undefined
          ? `${h.id}:s${h.season}e${h.episode}`
          : h.id;

      for (const localItem of latestLocal.history) {
        historyMap.set(makeKey(localItem), localItem);
      }

      for (const cloudItem of progressRes.history) {
        const key = makeKey(cloudItem);
        const prev = historyMap.get(key) ?? existingLocal.history.find((h) => makeKey(h) === key);
        if (!prev) {
          historyMap.set(key, cloudItem);
        } else if (prev.updatedAt > cloudItem.updatedAt) {
          // Keep newer local/Infuse progress that hasn't finished syncing up yet
          historyMap.set(key, prev);
        } else {
          const sameSession = cloudItem.updatedAt - prev.updatedAt <= 5000;
          historyMap.set(key, {
            ...cloudItem,
            name: prev.name !== prev.id ? prev.name : cloudItem.name,
            poster: prev.poster ?? cloudItem.poster,
            background: prev.background ?? cloudItem.background,
            ...(sameSession
              ? {
                  addonId: prev.addonId,
                  addonName: prev.addonName,
                  streamUrl: prev.streamUrl,
                  streamName: prev.streamName,
                  streamFilename: prev.streamFilename,
                  streamDescription: prev.streamDescription,
                  streamSourceVerified: prev.streamSourceVerified,
                }
              : {}),
            episodeTitle: prev.episodeTitle,
          });
        }
      }

      const mergedHistory = Array.from(historyMap.values())
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 100);

      const baseSettings =
        (settingsMutationSeq !== startSettingsSeq ? latestLocal.settings : existingLocal.settings) ??
        createDefaultSettings();

      const nextData: ProfileData = {
        addons: addonsMutationSeq === startAddonsSeq ? addonsRes.addons : latestLocal.addons,
        library: libraryMutationSeq === startLibSeq ? libRes.items : latestLocal.library,
        history: mergedHistory,
        watchedEpisodes:
          watchedMutationSeq === startWatchedSeq
            ? {
                ...latestLocal.watchedEpisodes,
                ...watchedRes.watchedEpisodes,
              }
            : latestLocal.watchedEpisodes,
        settings:
          settingsMutationSeq === startSettingsSeq
            ? {
                ...baseSettings,
                torboxApiKey: credsRes.torboxApiKey ?? baseSettings.torboxApiKey,
              }
            : latestLocal.settings,
      };

      await saveProfileData(targetProfileId, nextData);

      const currentBeforeSet = get();
      if (
        syncEpoch !== myEpoch ||
        currentBeforeSet.activeProfileId !== targetProfileId ||
        !currentBeforeSet.nuvioSession ||
        currentBeforeSet.nuvioSession.user.id !== expectedUserId
      ) {
        if (syncEpoch === myEpoch) set({ cloudSyncing: false });
        return;
      }

      set({
        nuvioSession: watchedRes.session,
        profileData: nextData,
        cloudSyncing: false,
        lastSyncedAt: Date.now(),
      });
    } catch (err) {
      if (syncEpoch === myEpoch) {
        set({ cloudSyncing: false });
        get().pushToast(
          err instanceof Error
            ? `Falha ao sincronizar com Nuvio Cloud: ${err.message}`
            : 'Erro na sincronização com Nuvio Cloud.',
          'error',
        );
      }
    }
  },

  selectProfile: async (profileId: string, pin?: string) => {
    const state = get();
    const target = state.profiles.find((p) => p.id === profileId);
    if (!target) {
      throw new Error('Perfil não encontrado.');
    }

    if (target.pinEnabled) {
      const lockTs = target.pinLockedUntil ? Date.parse(target.pinLockedUntil) : 0;
      if (Number.isFinite(lockTs) && lockTs > Date.now()) {
        const waitSec = Math.max(1, Math.ceil((lockTs - Date.now()) / 1000));
        throw new Error(`Perfil temporariamente bloqueado. Tente novamente em ${waitSec}s.`);
      }
      if (!pin || !/^[0-9]{4}$/.test(pin)) {
        throw new Error('Informe o PIN de 4 dígitos para entrar neste perfil.');
      }

      if (state.nuvioSession && target.cloudProfileIndex) {
        const res = await verifyCloudProfilePin(
          state.nuvioSession,
          target.cloudProfileIndex,
          pin,
        );
        set({ nuvioSession: res.session });
        if (!res.unlocked) {
          if (res.retryAfterSeconds > 0) {
            throw new Error(
              `Perfil temporariamente bloqueado. Tente novamente em ${res.retryAfterSeconds}s.`,
            );
          }
          throw new Error('PIN incorreto.');
        }
      } else if (target.localPinHash) {
        const candidateHash = await hashLocalPin(pin);
        if (candidateHash !== target.localPinHash) {
          throw new Error('PIN incorreto.');
        }
      } else {
        throw new Error('Conecte-se à internet para validar o PIN deste perfil.');
      }
    }

    ++syncEpoch;
    const data = await loadProfileData(profileId);
    setStoredActiveProfileId(profileId);
    set({
      activeProfileId: profileId,
      profileSelectedThisSession: true,
      profileData: data,
    });

    if (get().nuvioSession) {
      await get().syncCurrentProfileFromCloud();
    }
  },

  setProfilePin: async (profileId: string, newPin: string, currentPin?: string) => {
    if (!/^[0-9]{4}$/.test(newPin)) {
      throw new Error('O PIN deve conter exatamente 4 dígitos numéricos.');
    }
    const state = get();
    const target = state.profiles.find((p) => p.id === profileId);
    if (!target) throw new Error('Perfil não encontrado.');

    if (state.nuvioSession && target.cloudProfileIndex) {
      const { session } = await setCloudProfilePin(
        state.nuvioSession,
        target.cloudProfileIndex,
        newPin,
        currentPin,
      );
      const nextProfiles = state.profiles.map((p) =>
        p.id === profileId ? { ...p, pinEnabled: true } : p,
      );
      set({ nuvioSession: session, profiles: nextProfiles });
      return;
    }

    if (target.pinEnabled) {
      if (!target.localPinHash) {
        throw new Error('Conecte-se à internet para validar o PIN atual deste perfil.');
      }
      if (!currentPin || (await hashLocalPin(currentPin)) !== target.localPinHash) {
        throw new Error('PIN atual incorreto.');
      }
    }
    const localPinHash = await hashLocalPin(newPin);
    const nextProfiles = state.profiles.map((p) =>
      p.id === profileId ? { ...p, pinEnabled: true, localPinHash } : p,
    );
    await saveAllProfiles(nextProfiles);
    set({ profiles: nextProfiles });
  },

  removeProfilePin: async (profileId: string, currentPin?: string) => {
    const state = get();
    const target = state.profiles.find((p) => p.id === profileId);
    if (!target) throw new Error('Perfil não encontrado.');

    if (state.nuvioSession && target.cloudProfileIndex) {
      const { session } = await clearCloudProfilePin(
        state.nuvioSession,
        target.cloudProfileIndex,
        currentPin,
      );
      const nextProfiles = state.profiles.map((p) =>
        p.id === profileId ? { ...p, pinEnabled: false, pinLockedUntil: null } : p,
      );
      set({ nuvioSession: session, profiles: nextProfiles });
      return;
    }

    if (target.pinEnabled) {
      if (!target.localPinHash) {
        throw new Error('Conecte-se à internet para validar o PIN atual deste perfil.');
      }
      if (!currentPin || (await hashLocalPin(currentPin)) !== target.localPinHash) {
        throw new Error('PIN atual incorreto.');
      }
    }
    const nextProfiles = state.profiles.map((p) =>
      p.id === profileId ? { ...p, pinEnabled: false, localPinHash: undefined } : p,
    );
    await saveAllProfiles(nextProfiles);
    set({ profiles: nextProfiles });
  },

  unlockProfileWithAccountPassword: async (profileId: string, accountPassword: string) => {
    const state = get();
    const target = state.profiles.find((p) => p.id === profileId);
    if (!state.nuvioSession || !target?.cloudProfileIndex) {
      throw new Error('Disponível apenas para perfis da conta Nuvio Cloud.');
    }
    const { session } = await clearCloudProfilePinWithPassword(
      state.nuvioSession,
      target.cloudProfileIndex,
      accountPassword,
    );
    const nextProfiles = state.profiles.map((p) =>
      p.id === profileId ? { ...p, pinEnabled: false, pinLockedUntil: null } : p,
    );
    set({ nuvioSession: session, profiles: nextProfiles });
    await get().selectProfile(profileId);
  },

  createProfile: async (name: string, avatarIndex = 0) => {
    const state = get();
    const avatar = DEFAULT_AVATARS[avatarIndex % DEFAULT_AVATARS.length];

    if (state.nuvioSession) {
      const usedIndices = new Set(
        state.profiles.map((p) => p.cloudProfileIndex).filter(Boolean),
      );
      let nextIndex = 1;
      while (usedIndices.has(nextIndex) && nextIndex <= 6) nextIndex++;
      if (nextIndex > 6) {
        throw new Error('O Nuvio Cloud permite no máximo 6 perfis por conta.');
      }

      const payload = [
        ...state.profiles.map((p, i) => ({
          profile_index: p.cloudProfileIndex ?? i + 1,
          name: p.name,
          avatar_color_hex: p.avatarHex ?? '#8B5CF6',
          uses_primary_addons: p.usesPrimaryAddons ?? false,
        })),
        {
          profile_index: nextIndex,
          name: name.trim() || `Perfil ${nextIndex}`,
          avatar_color_hex: '#8B5CF6',
          uses_primary_addons: false,
        },
      ];

      await pushCloudProfiles(state.nuvioSession, payload);
      const { data: rows, session: nextSession } = await pullCloudProfiles(state.nuvioSession);
      const mapped = (rows ?? [])
        .sort((a, b) => a.profile_index - b.profile_index)
        .map(mapCloudProfileToUserProfile);
      set({ nuvioSession: nextSession, profiles: mapped });
      return mapped.find((p) => p.cloudProfileIndex === nextIndex) ?? mapped[mapped.length - 1];
    }

    const newProfile: UserProfile = {
      id: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || 'Novo Perfil',
      avatarColor: avatar.color,
      avatarEmoji: avatar.emoji,
      createdAt: Date.now(),
    };
    const nextProfiles = [...state.profiles, newProfile];
    const freshData = createDefaultProfileData();
    await saveAllProfiles(nextProfiles);
    await saveProfileData(newProfile.id, freshData);
    set({ profiles: nextProfiles });
    return newProfile;
  },

  updateProfile: async (profileId, updates) => {
    const state = get();
    const nextProfiles = state.profiles.map((p) =>
      p.id === profileId ? { ...p, ...updates } : p,
    );

    if (state.nuvioSession) {
      const target = nextProfiles.find((p) => p.id === profileId);
      if (target?.cloudProfileIndex) {
        await pushCloudProfiles(state.nuvioSession, [
          {
            profile_index: target.cloudProfileIndex,
            name: target.name,
            avatar_color_hex: target.avatarHex ?? '#8B5CF6',
            uses_primary_addons: target.usesPrimaryAddons ?? false,
          },
        ]);
      }
      set({ profiles: nextProfiles });
      return;
    }

    await saveAllProfiles(nextProfiles);
    set({ profiles: nextProfiles });
  },

  deleteProfile: async (profileId: string) => {
    const state = get();
    if (state.profiles.length <= 1) {
      state.pushToast('É necessário manter pelo menos um perfil ativo.', 'error');
      return;
    }

    if (state.nuvioSession) {
      const target = state.profiles.find((p) => p.id === profileId);
      if (target?.cloudProfileIndex === 1) {
        state.pushToast('O perfil principal da conta Nuvio não pode ser excluído.', 'error');
        return;
      }
      if (target?.cloudProfileIndex) {
        await deleteCloudProfile(state.nuvioSession, target.cloudProfileIndex);
      }
    }

    const nextProfiles = state.profiles.filter((p) => p.id !== profileId);
    if (!state.nuvioSession) {
      await saveAllProfiles(nextProfiles);
    }
    await deleteProfileData(profileId);

    if (state.activeProfileId === profileId) {
      ++syncEpoch;
      const nextActive = nextProfiles[0];
      const nextData = await loadProfileData(nextActive.id);
      setStoredActiveProfileId(nextActive.id);
      set({
        profiles: nextProfiles,
        activeProfileId: nextActive.id,
        profileSelectedThisSession: !nextActive.pinEnabled,
        profileData: nextData,
      });
      if (!nextActive.pinEnabled && get().nuvioSession) {
        void get().syncCurrentProfileFromCloud();
      }
    } else {
      set({ profiles: nextProfiles });
    }
  },

  switchProfileScreen: () => {
    set({ profileSelectedThisSession: false });
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  pushToast: (message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts, { id, message, type }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3800);
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  installAddon: async (rawUrl: string) => {
    const { settings } = get().profileData;
    const { transportUrl, manifest } = await fetchManifest(rawUrl, {
      enabled: settings.corsProxyEnabled,
      proxyUrl: settings.corsProxyUrl,
    });
    return get().installAddonFromManifest(transportUrl, manifest);
  },

  installAddonFromManifest: async (transportUrl, manifest) => {
    const state = get();
    const existingIdx = state.profileData.addons.findIndex(
      (a) => a.id === manifest.id || a.transportUrl === transportUrl,
    );

    const nextAddon: InstalledAddon = {
      id: manifest.id,
      transportUrl,
      manifest,
      enabled: true,
      installedAt: Date.now(),
    };

    const nextAddons = [...state.profileData.addons];
    if (existingIdx >= 0) {
      nextAddons[existingIdx] = { ...nextAddons[existingIdx], ...nextAddon };
    } else {
      nextAddons.push(nextAddon);
    }

    addonsMutationSeq++;
    const nextData: ProfileData = { ...state.profileData, addons: nextAddons };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);

    const pIdx = getActiveCloudAddonProfileIndex(state);
    if (pIdx) {
      runCloudPush(get, set, (session) => pushCloudAddons(session, pIdx, nextAddons));
    }
    return nextAddon;
  },

  toggleAddon: async (addonId) => {
    const state = get();
    addonsMutationSeq++;
    const nextAddons = state.profileData.addons.map((a) =>
      a.id === addonId ? { ...a, enabled: !a.enabled } : a,
    );
    const nextData: ProfileData = { ...state.profileData, addons: nextAddons };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);

    const pIdx = getActiveCloudAddonProfileIndex(state);
    if (pIdx) {
      runCloudPush(get, set, (session) => pushCloudAddons(session, pIdx, nextAddons));
    }
  },

  removeAddon: async (addonId) => {
    const state = get();
    addonsMutationSeq++;
    const nextAddons = state.profileData.addons.filter((a) => a.id !== addonId);
    const nextData: ProfileData = { ...state.profileData, addons: nextAddons };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);

    const pIdx = getActiveCloudAddonProfileIndex(state);
    if (pIdx) {
      runCloudPush(get, set, (session) => pushCloudAddons(session, pIdx, nextAddons));
    }
  },

  moveAddon: async (addonId, direction) => {
    const state = get();
    const list = [...state.profileData.addons];
    const index = list.findIndex((a) => a.id === addonId);
    if (index === -1) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= list.length) return;
    [list[index], list[targetIndex]] = [list[targetIndex], list[index]];
    addonsMutationSeq++;
    const nextData: ProfileData = { ...state.profileData, addons: list };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);

    const pIdx = getActiveCloudAddonProfileIndex(state);
    if (pIdx) {
      runCloudPush(get, set, (session) => pushCloudAddons(session, pIdx, list));
    }
  },

  upsertWatchHistory: async (item) => {
    const state = get();
    const safeDuration = Number.isFinite(item.duration) && item.duration > 0 ? item.duration : 0;
    const safeCurrentTime =
      Number.isFinite(item.currentTime) && item.currentTime > 0 ? item.currentTime : 0;
    const progress =
      safeDuration > 0
        ? Math.min(100, Math.max(0, Math.round((safeCurrentTime / safeDuration) * 100)))
        : 0;
    const completed = item.completed ?? progress >= 85;

    const entry: WatchHistoryItem = {
      ...item,
      currentTime: safeCurrentTime,
      duration: safeDuration,
      progress: completed ? Math.max(progress, 95) : progress,
      completed,
      updatedAt: Date.now(),
    };

    const filtered = state.profileData.history.filter((h) => {
      if (h.id !== item.id) return true;
      if (item.type === 'series' && item.season !== undefined && item.episode !== undefined) {
        return !(h.season === item.season && h.episode === item.episode);
      }
      return false;
    });
    const nextHistory = [entry, ...filtered].slice(0, 100);

    const hasEpisodeCoords =
      item.season !== undefined && item.episode !== undefined;
    const videoKey = item.videoId ? `${item.id}:${item.videoId}` : `${item.id}:${item.id}`;
    const seKey = hasEpisodeCoords ? `${item.id}:s${item.season}e${item.episode}` : null;

    const alreadyMarkedWatched = Boolean(
      state.profileData.watchedEpisodes[videoKey] ||
        (seKey && state.profileData.watchedEpisodes[seKey]),
    );

    let nextWatched = state.profileData.watchedEpisodes;
    if (completed) {
      watchedMutationSeq++;
      nextWatched = {
        ...nextWatched,
        [videoKey]: true,
        ...(seKey ? { [seKey]: true } : {}),
      };
    }

    const nextData: ProfileData = {
      ...state.profileData,
      history: nextHistory,
      watchedEpisodes: nextWatched,
    };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);

    const pIdx = getActiveCloudProfileIndex(state);
    if (pIdx) {
      runCloudPush(get, set, (session) => pushCloudWatchProgress(session, pIdx, entry));
      if (completed && !alreadyMarkedWatched) {
        runCloudPush(get, set, (session) =>
          pushCloudWatchedItems(session, pIdx, [
            {
              content_id: item.id,
              content_type: item.type,
              title: item.episodeTitle || item.name || '',
              season: item.season,
              episode: item.episode,
            },
          ]),
        );
      }
    }
  },

  removeWatchHistory: async (id, season, episode) => {
    const state = get();
    const isTargetedEpisode = season !== undefined && episode !== undefined;
    const matchesTarget = (h: WatchHistoryItem) =>
      h.id === id &&
      (!isTargetedEpisode || (h.season === season && h.episode === episode));

    const targets = state.profileData.history.filter(matchesTarget);
    const nextData: ProfileData = {
      ...state.profileData,
      history: state.profileData.history.filter((h) => !matchesTarget(h)),
    };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);

    const pIdx = getActiveCloudProfileIndex(state);
    if (pIdx && targets.length > 0) {
      for (const target of targets) {
        runCloudPush(get, set, (session) => deleteCloudWatchProgress(session, pIdx, target));
      }
    }
  },

  toggleEpisodeWatched: async (metaId, videoId, forcedState, metaInfo) => {
    const state = get();
    watchedMutationSeq++;
    const key = `${metaId}:${videoId}`;
    const seKey =
      metaInfo?.season !== undefined && metaInfo?.episode !== undefined
        ? `${metaId}:s${metaInfo.season}e${metaInfo.episode}`
        : null;

    const current = Boolean(state.profileData.watchedEpisodes[key] || (seKey && state.profileData.watchedEpisodes[seKey]));
    const nextVal = forcedState !== undefined ? forcedState : !current;
    const nextWatched = { ...state.profileData.watchedEpisodes };
    if (nextVal) {
      nextWatched[key] = true;
      if (seKey) nextWatched[seKey] = true;
    } else {
      delete nextWatched[key];
      if (seKey) delete nextWatched[seKey];
    }
    const nextData: ProfileData = {
      ...state.profileData,
      watchedEpisodes: nextWatched,
    };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);

    const pIdx = getActiveCloudProfileIndex(state);
    if (pIdx && nextVal) {
      runCloudPush(get, set, (session) =>
        pushCloudWatchedItems(session, pIdx, [
          {
            content_id: metaId,
            content_type: metaInfo?.type ?? 'series',
            title: metaInfo?.title ?? '',
            season: metaInfo?.season,
            episode: metaInfo?.episode,
          },
        ]),
      );
    }
  },

  markSeasonWatched: async (metaId, episodes, watched) => {
    const state = get();
    watchedMutationSeq++;
    const nextWatched = { ...state.profileData.watchedEpisodes };
    for (const ep of episodes) {
      const key = `${metaId}:${ep.id}`;
      const seKey =
        ep.season !== undefined && ep.episode !== undefined
          ? `${metaId}:s${ep.season}e${ep.episode}`
          : null;
      if (watched) {
        nextWatched[key] = true;
        if (seKey) nextWatched[seKey] = true;
      } else {
        delete nextWatched[key];
        if (seKey) delete nextWatched[seKey];
      }
    }
    const nextData: ProfileData = {
      ...state.profileData,
      watchedEpisodes: nextWatched,
    };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);

    const pIdx = getActiveCloudProfileIndex(state);
    if (pIdx && watched && episodes.length > 0) {
      runCloudPush(get, set, (session) =>
        pushCloudWatchedItems(
          session,
          pIdx,
          episodes.map((ep) => ({
            content_id: metaId,
            content_type: 'series',
            title: ep.title ?? '',
            season: ep.season,
            episode: ep.episode,
          })),
        ),
      );
    }
  },

  toggleLibraryItem: async (item) => {
    const state = get();
    libraryMutationSeq++;
    const exists = state.profileData.library.some((l) => l.id === item.id && l.type === item.type);
    const createdItem: LibraryItem = { ...item, addedAt: Date.now() };
    const nextLibrary = exists
      ? state.profileData.library.filter((l) => !(l.id === item.id && l.type === item.type))
      : [createdItem, ...state.profileData.library];

    const nextData: ProfileData = {
      ...state.profileData,
      library: nextLibrary,
    };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);

    const pIdx = getActiveCloudProfileIndex(state);
    if (pIdx) {
      if (exists) {
        runCloudPush(get, set, (session) =>
          deleteCloudLibraryItem(session, pIdx, item.id, item.type),
        );
      } else {
        runCloudPush(get, set, (session) => pushCloudLibraryItem(session, pIdx, createdItem));
      }
    }
    return !exists;
  },

  updateSettings: async (partial) => {
    const state = get();
    settingsMutationSeq++;
    const nextData: ProfileData = {
      ...state.profileData,
      settings: {
        ...state.profileData.settings,
        ...partial,
      },
    };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);

    const pIdx = getActiveCloudProfileIndex(state);
    if (pIdx && partial.torboxApiKey !== undefined) {
      const cleanedKey = partial.torboxApiKey.trim();
      if (cleanedKey) {
        runCloudPush(get, set, (session) => pushCloudTorboxCredential(session, pIdx, cleanedKey));
      } else {
        runCloudPush(get, set, (session) => deleteCloudTorboxCredential(session, pIdx));
      }
    }
  },

  updateSubtitleSettings: async (partial) => {
    const state = get();
    const nextData: ProfileData = {
      ...state.profileData,
      settings: {
        ...state.profileData.settings,
        subtitleSettings: {
          ...state.profileData.settings.subtitleSettings,
          ...partial,
        },
      },
    };
    set({ profileData: nextData });
    persistCurrentProfileData(state, nextData);
  },

  exportBackup: async () => {
    const state = get();
    return buildBackupPayload(state.profiles, state.activeProfileId);
  },

  importBackup: async (payload) => {
    ++syncEpoch;
    saveStoredNuvioSession(null);
    const { profiles, activeProfileId } = await restoreBackupPayload(payload);
    const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
    const activeId = activeProfile.id;
    setStoredActiveProfileId(activeId);
    const data = await loadProfileData(activeId);
    set({
      nuvioSession: null,
      lastSyncedAt: null,
      cloudSyncing: false,
      profiles,
      activeProfileId: activeId,
      profileSelectedThisSession: !activeProfile.pinEnabled,
      profileData: data,
    });
  },

  markStreamFailed: (url, reason) => {
    if (!url) return;
    set((state) => ({
      failedStreamUrls: {
        ...state.failedStreamUrls,
        [url]: reason || 'Falhou neste navegador',
      },
    }));
  },

  clearFailedStream: (url) => {
    if (!url) return;
    set((state) => {
      if (!state.failedStreamUrls[url]) return state;
      const next = { ...state.failedStreamUrls };
      delete next[url];
      return { failedStreamUrls: next };
    });
  },
}));
