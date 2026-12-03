import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  evaluateStreamCompatibility,
  isHlsStreamUrl,
  matchesPreferredLanguage,
  parseStreamMetadata,
  scoreStreamPreference,
} from '../streamParser';

describe('streamParser', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects HLS playlists via pathname or query params', () => {
    expect(isHlsStreamUrl('https://cdn.example.com/master.m3u8?token=123')).toBe(true);
    expect(isHlsStreamUrl('https://cdn.example.com/play?format=m3u8')).toBe(true);
    expect(isHlsStreamUrl('https://cdn.example.com/video.mp4')).toBe(false);
  });

  it('extracts resolution, HDR, codec, audio, extension, debrid status, and languages', () => {
    const info = parseStreamMetadata({
      name: '[TB+] Torrentio 4K',
      description: 'Show.S01E02.2160p.DV.HEVC.DD+5.1.DUAL.PT-BR 3.45 GB 👤 42',
      url: 'https://cdn.torbox.app/dl/Show.S01E02.mkv?token=abc',
    });

    expect(info.resolution).toBe('4K');
    expect(info.hdr).toBe('DV');
    expect(info.codec).toBe('HEVC');
    expect(info.audio).toBe('DD+');
    expect(info.fileExtension).toBe('MKV');
    expect(info.debridService).toBe('TB+');
    expect(info.isCached).toBe(true);
    expect(info.isUncachedDebrid).toBe(false);
    expect(info.sizeLabel).toBe('3.45 GB');
    expect(info.seeders).toBe(42);
    expect(info.languages).toEqual(expect.arrayContaining(['PT-BR', 'DUAL']));
  });

  it('flags uncached debrid streams accurately', () => {
    const info = parseStreamMetadata({
      name: '[TB Download] Addon',
      title: '⏳ Movie.2024.1080p.x264.mp4',
      url: 'https://cdn.example.com/resolve/123',
    });

    expect(info.isUncachedDebrid).toBe(true);
    expect(info.isCached).toBe(false);
    const compat = evaluateStreamCompatibility({ name: 'x', url: 'https://a.com/x.mp4' }, info, true);
    expect(compat.compatible).toBe(false);
    expect(compat.level).toBe('incompatible');
  });

  it('marks HTTP stream URLs as blocked under HTTPS page context', () => {
    vi.stubGlobal('window', {
      location: { protocol: 'https:' },
      navigator: { userAgent: 'Mozilla/5.0 Chrome/120.0.0.0', maxTouchPoints: 0, platform: 'Win32' },
    });

    const stream = { url: 'http://insecure.example.com/movie.mp4' };
    const parsed = parseStreamMetadata(stream);
    const compat = evaluateStreamCompatibility(stream, parsed, false);
    expect(compat.compatible).toBe(false);
    expect(compat.reason).toContain('HTTP');
  });

  it('ranks compatible preferred language and quality above non-preferred streams while keeping compatibility primary', () => {
    const ptbrMp4 = {
      name: '[TB+] Addon',
      description: 'Filme.2024.1080p.PT-BR.x264.mp4',
      url: 'https://cdn.example.com/filme-ptbr.mp4',
    };
    const engMp4 = {
      name: '[TB+] Addon',
      description: 'Movie.2024.1080p.ENG.x264.mp4',
      url: 'https://cdn.example.com/filme-eng.mp4',
    };
    const ptbrAvi = {
      name: 'Addon',
      description: 'Filme.2024.1080p.PT-BR.avi',
      url: 'https://cdn.example.com/filme-ptbr.avi',
    };

    const prefs = { preferredAudioLanguage: 'PT-BR' as const, preferredQuality: '1080p' as const };
    const sPt = scoreStreamPreference(ptbrMp4, parseStreamMetadata(ptbrMp4), true, prefs);
    const sEng = scoreStreamPreference(engMp4, parseStreamMetadata(engMp4), true, prefs);
    const sAvi = scoreStreamPreference(ptbrAvi, parseStreamMetadata(ptbrAvi), true, prefs);

    expect(sPt).toBeGreaterThan(sEng);
    expect(sEng).toBeGreaterThan(sAvi);
    expect(matchesPreferredLanguage(parseStreamMetadata(ptbrMp4), 'PT-BR')).toBe(true);
    expect(matchesPreferredLanguage(parseStreamMetadata(engMp4), 'PT-BR')).toBe(false);
  });
});
