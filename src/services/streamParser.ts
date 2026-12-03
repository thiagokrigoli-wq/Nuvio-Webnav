import type { ParsedStreamInfo } from '../types/app';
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
  if (/\b(av1)\b/i.test(combined)) codec = 'AV1';
  else if (/\b(hevc|h\.?265|x265)\b/i.test(combined)) codec = 'HEVC';
  else if (/\b(h\.?264|x264|avc)\b/i.test(combined)) codec = 'H.264';

  let audio: string | undefined;
  if (/\b(atmos)\b/i.test(combined)) audio = 'Atmos';
  else if (/\b(truehd)\b/i.test(combined)) audio = 'TrueHD';
  else if (/\b(dts-?hd|dts-?x|dts)\b/i.test(combined)) audio = 'DTS';
  else if (/\b(dd\+|eac3|ec-?3)\b/i.test(combined)) audio = 'DD+';
  else if (/\b(ac3|dd5\.1)\b/i.test(combined)) audio = 'AC3';
  else if (/\b(aac)\b/i.test(combined)) audio = 'AAC';

  const isUncachedDebrid = /\[(?:tb|rd|ad|pm|dl)\s*download\]|⏳/i.test(combined);

  let debridService: string | undefined;
  if (/\b(rd\+|real-?debrid|\[rd\+\])\b/i.test(combined)) debridService = 'RD+';
  else if (/\b(ad\+|all-?debrid|\[ad\+\])\b/i.test(combined)) debridService = 'AD+';
  else if (/\b(tb\+|\[tb\+\])\b/i.test(combined)) debridService = 'TB+';
  else if (/\b(pm\+|premiumize|\[pm\+\])\b/i.test(combined)) debridService = 'PM+';
  else if (/\b(dl\+|debrid-?link|\[dl\+\])\b/i.test(combined)) debridService = 'DL+';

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
  const seedMatch = combined.match(/(?:👤|seed(?:er)?s?[:\s]*)(\d+)/i);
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
  const isHls = /\.m3u8(\?|$)/i.test(url) || /m3u8/i.test(url);
  const isMagnetOrInfoHash = Boolean(stream.infoHash && !stream.url);
  const isDirectPlayable = Boolean(url && /^https?:\/\//i.test(url) && !stream.behaviorHints?.notWebReady);

  let fileExtension: string | undefined;
  const extSource = `${stream.behaviorHints?.filename ?? ''} ${url} ${rawDesc} ${rawName}`;
  if (isHls) {
    fileExtension = 'HLS';
  } else {
    const extMatch = extSource.match(/\.(mp4|mkv|webm|avi|mov|m4v|ts)(?=[\s?&#"')\]]|$)/i);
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

let cachedHevcSupport: boolean | null = null;
export function browserSupportsHevc(): boolean {
  if (cachedHevcSupport !== null) return cachedHevcSupport;
  if (typeof document === 'undefined') return false;
  const v = document.createElement('video');
  cachedHevcSupport =
    v.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"') !== '' ||
    v.canPlayType('video/mp4; codecs="hev1.1.6.L93.B0"') !== '';
  return cachedHevcSupport;
}

export function evaluateStreamCompatibility(
  stream: StremioStream,
  parsed: ParsedStreamInfo,
  canResolveP2p = false,
): { compatible: boolean; reason?: string } {
  if (!stream.url && !stream.externalUrl) {
    if (!stream.infoHash || !canResolveP2p) {
      return { compatible: false, reason: 'Torrent P2P' };
    }
  }

  const isIos = isAppleMobileDevice();
  const ext = parsed.fileExtension;

  if (isIos) {
    if (ext === 'MKV' || ext === 'AVI' || ext === 'TS') {
      return { compatible: false, reason: `${ext} (Use Infuse/VLC no iOS)` };
    }
    if (parsed.audio === 'DTS' || parsed.audio === 'TrueHD' || parsed.audio === 'AC3') {
      return { compatible: false, reason: `Áudio ${parsed.audio} (Use Infuse/VLC)` };
    }
    if (parsed.hdr === 'DV' && ext !== 'MP4' && ext !== 'HLS') {
      return { compatible: false, reason: 'Dolby Vision (Use Infuse)' };
    }
    return { compatible: true };
  }

  if (ext === 'AVI') {
    return { compatible: false, reason: 'AVI (Use VLC)' };
  }
  if (parsed.hdr === 'DV') {
    return { compatible: false, reason: 'Dolby Vision (Pode exigir VLC)' };
  }
  if (parsed.codec === 'HEVC' && !browserSupportsHevc()) {
    return { compatible: false, reason: 'HEVC não suportado (Use VLC)' };
  }
  if (parsed.audio === 'DTS' || parsed.audio === 'TrueHD') {
    return { compatible: false, reason: `Áudio ${parsed.audio} (Pode exigir VLC)` };
  }

  return { compatible: true };
}

export function buildExternalPlayerUrls(streamUrl: string) {
  return {
    vlc: `vlc://${streamUrl}`,
    infuse: `infuse://x-callback-url/play?url=${encodeURIComponent(streamUrl)}`,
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
