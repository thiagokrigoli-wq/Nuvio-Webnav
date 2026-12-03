export type StremioContentType = 'movie' | 'series' | 'channel' | 'tv' | 'anime' | string;

export interface StremioExtraDescriptor {
  name: string;
  isRequired?: boolean;
  options?: string[];
  optionsLimit?: number;
}

export interface StremioCatalogDescriptor {
  type: StremioContentType;
  id: string;
  name?: string;
  extra?: StremioExtraDescriptor[];
  extraSupported?: string[];
  extraRequired?: string[];
}

export interface StremioResourceObject {
  name: 'catalog' | 'meta' | 'stream' | 'subtitles' | string;
  types?: StremioContentType[];
  idPrefixes?: string[];
}

export type StremioResource =
  | 'catalog'
  | 'meta'
  | 'stream'
  | 'subtitles'
  | StremioResourceObject
  | string;

export interface StremioManifest {
  id: string;
  version: string;
  name: string;
  description?: string;
  logo?: string;
  background?: string;
  types: StremioContentType[];
  resources: StremioResource[];
  catalogs?: StremioCatalogDescriptor[];
  idPrefixes?: string[];
  behaviorHints?: {
    adult?: boolean;
    p2p?: boolean;
    configurable?: boolean;
    configurationRequired?: boolean;
  };
}

export interface StremioMetaLink {
  name: string;
  category: string;
  url?: string;
}

export interface StremioMetaPreview {
  id: string;
  type: StremioContentType;
  name: string;
  poster?: string;
  posterShape?: 'poster' | 'landscape' | 'square' | string;
  background?: string;
  logo?: string;
  description?: string;
  releaseInfo?: string;
  imdbRating?: string;
  genres?: string[];
  runtime?: string;
  year?: number | string;
  links?: StremioMetaLink[];
}

export interface StremioVideo {
  id: string;
  title?: string;
  name?: string;
  released?: string;
  overview?: string;
  description?: string;
  thumbnail?: string;
  episode?: number;
  season?: number;
  number?: number;
  streams?: StremioStream[];
}

export interface StremioMetaDetail extends StremioMetaPreview {
  cast?: string[];
  director?: string[];
  writer?: string[];
  awards?: string;
  country?: string;
  language?: string;
  website?: string;
  imdb_id?: string;
  videos?: StremioVideo[];
  trailerStreams?: Array<{ title?: string; ytId?: string }>;
  behaviorHints?: {
    defaultVideoId?: string;
    hasScheduledVideos?: boolean;
  };
}

export interface StremioSubtitle {
  id: string;
  url: string;
  lang: string;
  label?: string;
}

export interface StremioStreamBehaviorHints {
  notWebReady?: boolean;
  bingeGroup?: string;
  filename?: string;
  videoSize?: number;
  videoHash?: string;
  countryWhitelist?: string[];
  proxyHeaders?: {
    request?: Record<string, string>;
    response?: Record<string, string>;
  };
}

export interface StremioStream {
  url?: string;
  externalUrl?: string;
  ytId?: string;
  infoHash?: string;
  fileIdx?: number;
  name?: string;
  title?: string;
  description?: string;
  subtitles?: StremioSubtitle[];
  sources?: string[];
  behaviorHints?: StremioStreamBehaviorHints;
}

export interface StremioCatalogResponse {
  metas: StremioMetaPreview[];
}

export interface StremioMetaResponse {
  meta: StremioMetaDetail;
}

export interface StremioStreamsResponse {
  streams: StremioStream[];
}

export interface StremioSubtitlesResponse {
  subtitles: StremioSubtitle[];
}
