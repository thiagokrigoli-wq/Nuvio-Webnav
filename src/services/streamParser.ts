import type {
  ParsedStreamInfo,
  PreferredStreamLanguage,
  PreferredStreamQuality,
} from '../types/app';
import type { StremioStream } from '../types/stremio';
import { isAppleMobileDevice } from '../utils/fullscreen';

const LANGUAGE_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  { regex: /\b(pt-?br|dublado|portugu[eê]s|brazil|bra)\b/i, label: 'PT-BR' },
  { regex: /\b(pt-?pt|portugal)\b/i, label: 'PT-PT' },
  { regex: /\b(dual[\s.-]?audio|dual)\b/i, label: 'DUAL' },
  { regex: /\b(multi(?:[\s.-]?audio)?)\b/i, label: 'MULTI' },
  { regex: /\b(eng|english|ingl[eê]s)\b/i, label: 'ENG' },
  { regex: /\b(spa|esp|spanish|latino|castellano)\b/i, label: 'ESP' },
  { regex: /\b(jpn|japanese|jap)\b/i, label: 'JPN' },
  { regex: /\b(fre|fra|french)\b/i, label: 'FRA' },
];

export function isHlsStreamUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (/\.m3u8$/i.test(parsed.pathname)) return true;
    const fmt = parsed.searchParams.get('format') || parsed.searchParams.get('type');
    if (fmt && /^m3u8$/i.test(fmt)) return true;
  } catch {
    // Ignore invalid URL syntax
  }
  return /\.m3u8(\?|$|#)/i.test(url);
}

export function parseStreamMetadata(stream: StremioStream): ParsedStreamInfo {
  const rawName = (stream.name ?? '').trim();
  const rawDesc = (stream.description ?? stream.title ?? '').trim();
  const combined = `${rawName} ${rawDesc} ${stream.behaviorHints?.filename ?? ''}`;

  let resolution: ParsedStreamInfo['resolution'];
  if (/\b(2160p|4k|uhd)\b/i.test(combined)) resolution = '4K';
  else if (/\b1080p\b/i.test(combined)) resolution = '1080p';
  else if (/\b720p\b/i.test(combined)) resolution = '720p';
  else if (/\b480p\b/i.test(combined)) resolution = '480p';
  else if (/\b(sd|dvdrip|cam)\b/i.test(combined)) resolution = 'SD';

  let hdr: ParsedStreamInfo['hdr'];
  if (/\b(dolby[\s.-]?vision|dv|dovi)\b/i.test(combined)) hdr = 'DV';
  else if (/\bhdr10\+/i.test(combined)) hdr = 'HDR10+';
  else if (/\bhdr(?:10)?\b/i.test(combined)) hdr = 'HDR';

  let codec: string | undefined;
  if (/(?:^|[\s._\-[\]()])(av1)(?=[\s._\-[\]()]|$)/i.test(combined)) codec = 'AV1';
  else if (/(?:^|[\s._\-[\]()])(hevc|h\.?265|x265)(?=[\s._\-[\]()]|$)/i.test(combined)) codec = 'HEVC';
  else if (/(?:^|[\s._\-[\]()])(h\.?264|x264|avc)(?=[\s._\-[\]()]|$)/i.test(combined)) codec = 'H.264';

  let audio: string | undefined;
  if (/(?:^|[\s._\-[\]()])(atmos)(?=[\s._\-[\]()]|$)/i.test(combined)) audio = 'Atmos';
  else if (/(?:^|[\s._\-[\]()])(truehd)(?=[\s._\-[\]()]|$)/i.test(combined)) audio = 'TrueHD';
  else if (/(?:^|[\s._\-[\]()])(dts-?hd|dts-?x|dts)(?=[\s._\-[\]()]|$)/i.test(combined)) audio = 'DTS';
  else if (/(?:^|[\s._\-[\]()])(dd\+|ddp(?:\d\.\d)?|e-?ac-?3)(?=[\s._\-[\]()\d]|$)/i.test(combined))
    audio = 'DD+';
  else if (/(?:^|[\s._\-[\]()])(ac-?3|dd5\.1)(?=[\s._\-[\]()]|$)/i.test(combined)) audio = 'AC3';
  else if (/(?:^|[\s._\-[\]()])(aac)(?=[\s._\-[\]()]|$)/i.test(combined)) audio = 'AAC';

  const isUncachedDebrid = /\[(?:tb|rd|ad|pm|dl)\s*download\]|⏳/i.test(combined);

  let debridService: string | undefined;
  if (/\[rd\+\]|(?:^|\s)rd\+(?=\s|$)|\breal-?debrid\b/i.test(combined)) debridService = 'RD+';
  else if (/\[ad\+\]|(?:^|\s)ad\+(?=\s|$)|\ball-?debrid\b/i.test(combined)) debridService = 'AD+';
  else if (/\[tb\+\]|(?:^|\s)tb\+(?=\s|$)|\btorbox\b/i.test(combined)) debridService = 'TB+';
  else if (/\[pm\+\]|(?:^|\s)pm\+(?=\s|$)|\bpremiumize\b/i.test(combined)) debridService = 'PM+';
  else if (/\[dl\+\]|(?:^|\s)dl\+(?=\s|$)|\bdebrid-?link\b/i.test(combined)) debridService = 'DL+';

  const isCached = Boolean(
    !isUncachedDebrid &&
      (debridService ||
        /[⚡🚀]/.test(combined) ||
        /\b(cached|instant)\b/i.test(combined)),
  );

  let sizeLabel: string | undefined;
  const sizeMatch = combined.match(/(\d+(?:[.,]\d+)?\s*(?:GB|MB|TB))/i);
  if (sizeMatch) {
    sizeLabel = sizeMatch[1].replace(',', '.').toUpperCase();
  } else if (stream.behaviorHints?.videoSize) {
    const gb = stream.behaviorHints.videoSize / (1024 * 1024 * 1024);
    sizeLabel =
      gb >= 1
        ? `${gb.toFixed(2)} GB`
        : `${(stream.behaviorHints.videoSize / (1024 * 1024)).toFixed(0)} MB`;
  }

  let seeders: number | undefined;
  const seedMatch = combined.match(/(?:👤\s*|seed(?:er)?s?[:\s]*)(\d+)/i);
  if (seedMatch) {
    seeders = Number(seedMatch[1]);
  }

  const languages: string[] = [];
  for (const { regex, label } of LANGUAGE_PATTERNS) {
    if (regex.test(combined) && !languages.includes(label)) {
      languages.push(label);
    }
  }
  if (/🇧🇷/.test(combined) && !languages.includes('PT-BR')) languages.unshift('PT-BR');
  if (/🇵🇹/.test(combined) && !languages.includes('PT-PT')) languages.push('PT-PT');
  if (/🇺🇸|🇬🇧/.test(combined) && !languages.includes('ENG')) languages.push('ENG');

  const url = stream.url ?? '';
  const isHls = isHlsStreamUrl(url);
  const isMagnetOrInfoHash = Boolean(
    (stream.infoHash && !stream.url) || url.startsWith('magnet:'),
  );
  const isDirectPlayable = Boolean(url && /^https?:\/\//i.test(url) && !stream.behaviorHints?.notWebReady);

  let fileExtension: string | undefined;
  if (isHls) {
    fileExtension = 'HLS';
  } else {
    const extRegex = /\.(mp4|mkv|webm|avi|mov|m4v|ts)(?=[\s?&#"')\]]|$)/i;
    let urlPath = url;
    try {
      urlPath = new URL(url).pathname;
    } catch {
      // Keep raw URL
    }
    const extMatch =
      urlPath.match(extRegex) ??
      (stream.behaviorHints?.filename ?? '').match(extRegex) ??
      `${rawDesc} ${rawName}`.match(extRegex);
    if (extMatch) {
      const ext = extMatch[1].toUpperCase();
      fileExtension = ext === 'M4V' ? 'MP4' : ext;
    }
  }

  return {
    resolution,
    hdr,
    codec,
    audio,
    fileExtension,
    isCached,
    isUncachedDebrid,
    debridService,
    sizeLabel,
    seeders,
    languages,
    isDirectPlayable,
    isHls,
    isMagnetOrInfoHash,
    cleanTitle: rawName || 'Stream',
    cleanDescription: rawDesc || stream.behaviorHints?.filename || url || 'Fonte sem descrição',
  };
}

let cachedCodecSupport: {
  hevc: boolean;
  av1: boolean;
  ac3: boolean;
  eac3: boolean;
} | null = null;

function getBrowserCodecSupport() {
  if (cachedCodecSupport) return cachedCodecSupport;
  if (typeof document === 'undefined') {
    return { hevc: false, av1: false, ac3: false, eac3: false };
  }
  const v = document.createElement('video');
  cachedCodecSupport = {
    hevc:
      v.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"') !== '' ||
      v.canPlayType('video/mp4; codecs="hev1.1.6.L93.B0"') !== '',
    av1: v.canPlayType('video/mp4; codecs="av01.0.04M.08"') !== '',
    ac3: v.canPlayType('audio/mp4; codecs="ac-3"') !== '',
    eac3: v.canPlayType('audio/mp4; codecs="ec-3"') !== '',
  };
  return cachedCodecSupport;
}

export function browserSupportsHevc(): boolean {
  return getBrowserCodecSupport().hevc;
}

export type StreamCompatibilityLevel = 'compatible' | 'uncertain' | 'incompatible';

export interface StreamCompatibilityResult {
  compatible: boolean;
  level: StreamCompatibilityLevel;
  score: number;
  reason?: string;
}

export function evaluateStreamCompatibility(
  stream: StremioStream,
  parsed: ParsedStreamInfo,
  canResolveP2p = false,
): StreamCompatibilityResult {
  if (stream.url?.startsWith('magnet:')) {
    return {
      compatible: false,
      level: 'incompatible',
      score: 0,
      reason: 'Link Magnet (App Torrent)',
    };
  }

  if (!stream.url && !stream.externalUrl) {
    if (!stream.infoHash || !canResolveP2p) {
      return { compatible: false, level: 'incompatible', score: 0, reason: 'Torrent P2P' };
    }
  }

  if (stream.behaviorHints?.notWebReady) {
    return {
      compatible: false,
      level: 'incompatible',
      score: 0,
      reason: 'Não suportado no Web (Use VLC)',
    };
  }

  if (parsed.isUncachedDebrid) {
    return {
      compatible: false,
      level: 'incompatible',
      score: 1,
      reason: 'Não está em cache (Debrid)',
    };
  }

  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    stream.url?.startsWith('http://')
  ) {
    return {
      compatible: false,
      level: 'incompatible',
      score: 0,
      reason: 'HTTP bloqueado em HTTPS',
    };
  }

  const isIos = isAppleMobileDevice();
  const ext = parsed.fileExtension;
  const support = getBrowserCodecSupport();

  if (isIos) {
    if (ext === 'MKV' || ext === 'AVI' || ext === 'TS') {
      return {
        compatible: false,
        level: 'incompatible',
        score: 0,
        reason: `${ext} (Use Infuse/VLC no iOS)`,
      };
    }
    if (parsed.audio === 'DTS' || parsed.audio === 'TrueHD' || parsed.audio === 'AC3') {
      return {
        compatible: false,
        level: 'incompatible',
        score: 0,
        reason: `Áudio ${parsed.audio} (Use Infuse/VLC)`,
      };
    }
    if (parsed.hdr === 'DV' && ext !== 'MP4' && ext !== 'HLS') {
      return {
        compatible: false,
        level: 'incompatible',
        score: 0,
        reason: 'Dolby Vision (Use Infuse)',
      };
    }
    if (ext === 'MP4' || ext === 'HLS') {
      return { compatible: true, level: 'compatible', score: 3 };
    }
    return {
      compatible: true,
      level: 'uncertain',
      score: 2,
      reason: 'Formato não informado (testar)',
    };
  }

  if (ext === 'AVI') {
    return { compatible: false, level: 'incompatible', score: 0, reason: 'AVI (Use VLC)' };
  }
  if (parsed.hdr === 'DV') {
    return {
      compatible: false,
      level: 'incompatible',
      score: 0,
      reason: 'Dolby Vision (Use VLC)',
    };
  }
  if (parsed.codec === 'HEVC' && !support.hevc) {
    return {
      compatible: false,
      level: 'incompatible',
      score: 0,
      reason: 'HEVC não suportado (Use VLC)',
    };
  }
  if (parsed.codec === 'AV1' && !support.av1) {
    return {
      compatible: false,
      level: 'incompatible',
      score: 0,
      reason: 'AV1 não suportado (Use VLC)',
    };
  }
  if (parsed.audio === 'DTS' || parsed.audio === 'TrueHD' || parsed.audio === 'Atmos') {
    return {
      compatible: false,
      level: 'incompatible',
      score: 0,
      reason: `Áudio ${parsed.audio} (Use VLC)`,
    };
  }
  if (parsed.audio === 'AC3' && !support.ac3) {
    return {
      compatible: false,
      level: 'incompatible',
      score: 0,
      reason: 'Áudio AC3 não suportado (Use VLC)',
    };
  }
  if (parsed.audio === 'DD+' && !support.eac3) {
    return {
      compatible: false,
      level: 'incompatible',
      score: 0,
      reason: 'Áudio DD+ não suportado (Use VLC)',
    };
  }

  // On desktop browsers, MP4/HLS/WebM (or MKV with explicit H.264) are reliable;
  // MKV without explicit H.264 or 4K without explicit H.264 can still fail internally.
  if (ext === 'MP4' || ext === 'HLS' || ext === 'WEBM') {
    return { compatible: true, level: 'compatible', score: 3 };
  }
  if (ext === 'MKV' && parsed.codec === 'H.264') {
    return { compatible: true, level: 'compatible', score: 3 };
  }
  if (ext === 'MKV') {
    return {
      compatible: true,
      level: 'uncertain',
      score: 2,
      reason: 'MKV (pode exigir VLC)',
    };
  }
  if (parsed.resolution === '4K' && parsed.codec !== 'H.264') {
    return {
      compatible: true,
      level: 'uncertain',
      score: 2,
      reason: '4K sem codec informado',
    };
  }

  return { compatible: true, level: 'compatible', score: 3 };
}

export interface StreamPreferenceOptions {
  preferredAudioLanguage?: PreferredStreamLanguage;
  preferredQuality?: PreferredStreamQuality;
}

export function matchesPreferredLanguage(
  parsed: ParsedStreamInfo,
  prefLang?: PreferredStreamLanguage,
): boolean {
  if (!prefLang || prefLang === 'any') return false;
  if (prefLang === 'PT-BR') {
    return (
      parsed.languages.includes('PT-BR') ||
      parsed.languages.includes('DUAL') ||
      parsed.languages.includes('MULTI')
    );
  }
  if (prefLang === 'DUAL') {
    return (
      parsed.languages.includes('DUAL') ||
      parsed.languages.includes('MULTI') ||
      parsed.languages.includes('PT-BR')
    );
  }
  if (prefLang === 'ENG') {
    return (
      parsed.languages.includes('ENG') ||
      parsed.languages.includes('DUAL') ||
      parsed.languages.includes('MULTI')
    );
  }
  return false;
}

export function scoreStreamPreference(
  stream: StremioStream,
  parsed: ParsedStreamInfo,
  canResolveP2p = false,
  prefs?: StreamPreferenceOptions,
): number {
  const compat = evaluateStreamCompatibility(stream, parsed, canResolveP2p);
  let total = compat.score * 100;

  if (compat.compatible) {
    if (parsed.isCached && !parsed.isUncachedDebrid) {
      total += 25;
    }

    const prefLang = prefs?.preferredAudioLanguage;
    if (prefLang && prefLang !== 'any') {
      if (prefLang === 'PT-BR') {
        if (parsed.languages.includes('PT-BR')) total += 40;
        else if (parsed.languages.includes('DUAL') || parsed.languages.includes('MULTI')) total += 28;
      } else if (prefLang === 'DUAL') {
        if (parsed.languages.includes('DUAL') || parsed.languages.includes('MULTI')) total += 40;
        else if (parsed.languages.includes('PT-BR')) total += 24;
      } else if (prefLang === 'ENG') {
        if (parsed.languages.includes('ENG')) total += 40;
        else if (parsed.languages.includes('DUAL') || parsed.languages.includes('MULTI')) total += 24;
      }
    }

    const prefQuality = prefs?.preferredQuality ?? 'auto';
    if (prefQuality === 'auto') {
      if (parsed.resolution === '1080p') total += 8;
      else if (parsed.resolution === '4K') total += 6;
      else if (parsed.resolution === '720p') total += 4;
    } else if (parsed.resolution === prefQuality) {
      total += 20;
    } else if (prefQuality === '4K' && parsed.resolution === '1080p') {
      total += 8;
    } else if (prefQuality === '1080p' && parsed.resolution === '720p') {
      total += 6;
    }
  }

  return total;
}

export interface ExternalPlayerOptions {
  positionSeconds?: number;
  filename?: string;
  xSuccessUrl?: string;
}

export function buildExternalPlayerUrls(
  streamUrl: string,
  options?: ExternalPlayerOptions,
) {
  const parts = [`url=${encodeURIComponent(streamUrl)}`];
  if (options?.positionSeconds && options.positionSeconds > 5) {
    parts.push(`position=${Math.floor(options.positionSeconds)}`);
  }
  if (options?.filename) {
    parts.push(`filename=${encodeURIComponent(options.filename)}`);
  }
  if (options?.xSuccessUrl) {
    parts.push(`x-success=${encodeURIComponent(options.xSuccessUrl)}`);
  }
  return {
    vlc: `vlc://${streamUrl}`,
    infuse: `infuse://x-callback-url/play?${parts.join('&')}`,
    outplayer: `outplayer://${streamUrl}`,
  };
}

export function buildMagnetUrl(stream: StremioStream): string | null {
  if (!stream.infoHash) return null;
  const dn = stream.behaviorHints?.filename || stream.title || stream.name || 'Nuvio Stream';
  const trackers = (stream.sources ?? [])
    .filter((s) => s.startsWith('tracker:'))
    .map((s) => `&tr=${encodeURIComponent(s.slice('tracker:'.length))}`)
    .join('');
  return `magnet:?xt=urn:btih:${stream.infoHash}&dn=${encodeURIComponent(dn)}${trackers}`;
}

export function buildLocalTorrentStreamUrl(
  stream: StremioStream,
  serverUrl: string,
): string | null {
  if (!stream.infoHash || !serverUrl.trim()) return null;
  const base = serverUrl.trim().replace(/\/$/, '');
  const idx = stream.fileIdx ?? 0;

  // TorrServer pattern (usually port 8090 or /stream?link=...)
  if (/:8090\b/i.test(base) || /torrserver/i.test(base)) {
    const magnet = buildMagnetUrl(stream) ?? `magnet:?xt=urn:btih:${stream.infoHash}`;
    return `${base}/stream?link=${encodeURIComponent(magnet)}&index=${idx}&play`;
  }

  // Stremio Service pattern (default http://127.0.0.1:11470/{infoHash}/{fileIdx})
  return `${base}/${stream.infoHash}/${idx}`;
}
