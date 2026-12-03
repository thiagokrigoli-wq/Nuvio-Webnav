import type { StremioContentType, StremioManifest } from './stremio';

export interface InstalledAddon {
  id: string;
  transportUrl: string;
  manifest: StremioManifest;
  enabled: boolean;
  installedAt: number;
  isDefault?: boolean;
}

export interface WatchHistoryItem {
  id: string; // meta id (e.g. tt1234567)
  type: StremioContentType;
  name: string;
  poster?: string;
  background?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  videoId?: string; // e.g. tt1234567:1:2
  addonId?: string;
  addonName?: string;
  streamUrl?: string;
  streamName?: string;
  streamFilename?: string;
  streamDescription?: string;
  streamSourceVerified?: boolean;
  currentTime: number;
  duration: number;
  progress: number; // 0 to 100
  updatedAt: number;
  completed?: boolean;
}

export type WatchedEpisodeMap = Record<string, boolean>;

export interface LibraryItem {
  id: string;
  type: StremioContentType;
  name: string;
  poster?: string;
  background?: string;
  releaseInfo?: string;
  imdbRating?: string;
  genres?: string[];
  addedAt: number;
}

export interface SubtitleSettings {
  fontSize: number; // px, e.g. 22
  textColor: string;
  backgroundColor: string;
  backgroundOpacity: number; // 0 to 1
  delayMs: number;
  edgeStyle: 'shadow' | 'outline' | 'none';
}

export type PreferredStreamLanguage = 'PT-BR' | 'DUAL' | 'ENG' | 'any';
export type PreferredStreamQuality = 'auto' | '4K' | '1080p' | '720p';
export type AutoSubtitleLanguage = 'pob' | 'por' | 'eng' | 'spa' | 'off';

export interface ProfileSettings {
  corsProxyEnabled: boolean;
  corsProxyUrl: string;
  torrentServerEnabled: boolean;
  torrentServerUrl: string;
  torboxApiKey: string;
  autoPlayNextEpisode: boolean;
  defaultPlaybackRate: number;
  preferredAudioLanguage?: PreferredStreamLanguage;
  preferredQuality?: PreferredStreamQuality;
  autoSubtitleLanguage?: AutoSubtitleLanguage;
  subtitleSettings: SubtitleSettings;
}

export interface UserProfile {
  id: string;
  name: string;
  avatarColor: string;
  avatarEmoji: string;
  createdAt: number;
  cloudProfileIndex?: number;
  usesPrimaryAddons?: boolean;
  avatarHex?: string;
  avatarUrl?: string;
  pinEnabled?: boolean;
  pinLockedUntil?: string | null;
  localPinHash?: string;
}

export interface ProfileData {
  addons: InstalledAddon[];
  history: WatchHistoryItem[];
  watchedEpisodes: WatchedEpisodeMap;
  library: LibraryItem[];
  settings: ProfileSettings;
}

export interface NuvioBackupPayload {
  version: 1;
  exportedAt: string;
  activeProfileId: string | null;
  profiles: UserProfile[];
  profileData: Record<string, ProfileData>;
}

export interface ParsedStreamInfo {
  resolution?: '4K' | '1080p' | '720p' | '480p' | 'SD';
  hdr?: 'DV' | 'HDR10+' | 'HDR';
  codec?: string;
  audio?: string;
  fileExtension?: string;
  isCached?: boolean;
  isUncachedDebrid?: boolean;
  debridService?: string;
  sizeLabel?: string;
  seeders?: number;
  languages: string[];
  isDirectPlayable: boolean;
  isHls: boolean;
  isMagnetOrInfoHash: boolean;
  cleanTitle: string;
  cleanDescription: string;
}
