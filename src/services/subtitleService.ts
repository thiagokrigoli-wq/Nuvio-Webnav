import { applyCorsProxy, type CorsConfig } from './stremioClient';
import type { AutoSubtitleLanguage } from '../types/app';

export interface SubtitleCue {
  startSeconds: number;
  endSeconds: number;
  text: string;
}

function parseTimestampToSeconds(ts: string): number {
  const normalized = ts.trim().replace(',', '.');
  const parts = normalized.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]) || 0;
    const m = Number(parts[1]) || 0;
    const s = Number(parts[2]) || 0;
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const m = Number(parts[0]) || 0;
    const s = Number(parts[1]) || 0;
    return m * 60 + s;
  }
  return 0;
}

function formatVttTime(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const hrs = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/**
 * Converts SRT, ASS/SSA (Dialogue extraction with Format columns), or VTT text into normalized cues and WebVTT string.
 */
export function parseSubtitleText(rawText: string): {
  cues: SubtitleCue[];
  vttContent: string;
} {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const cues: SubtitleCue[] = [];

  if (/^\[Script Info\]/im.test(cleaned)) {
    const lines = cleaned.split('\n');
    let inEvents = false;
    let startIdx = 1;
    let endIdx = 2;
    let textIdx = 9;
    let colCount = 10;

    for (const line of lines) {
      const trimmedLine = line.trim();
      if (/^\[Events\]/i.test(trimmedLine)) {
        inEvents = true;
        continue;
      }
      if (/^\[.*\]/.test(trimmedLine)) {
        inEvents = false;
        continue;
      }
      if (inEvents && /^Format:/i.test(trimmedLine)) {
        const cols = trimmedLine
          .slice('Format:'.length)
          .split(',')
          .map((c) => c.trim().toLowerCase());
        const s = cols.indexOf('start');
        const e = cols.indexOf('end');
        const t = cols.indexOf('text');
        if (s >= 0 && e >= 0 && t >= 0) {
          startIdx = s;
          endIdx = e;
          textIdx = t;
          colCount = cols.length;
        }
        continue;
      }
      if (!/^Dialogue:/i.test(trimmedLine)) continue;
      const payload = trimmedLine.slice('Dialogue:'.length).trim();
      const cols = payload.split(',');
      if (cols.length < colCount) continue;
      const startSeconds = parseTimestampToSeconds(cols[startIdx]);
      const endSeconds = parseTimestampToSeconds(cols[endIdx]);
      const rawDialogue = cols.slice(textIdx).join(',');
      const text = rawDialogue
        .replace(/\{[^}]*\}/g, '')
        .replace(/\\N/gi, '\n')
        .replace(/\\n/g, '\n')
        .trim();
      if (text) {
        cues.push({ startSeconds, endSeconds, text });
      }
    }
  } else {
    // SRT or WebVTT parser
    const withoutHeader = cleaned.replace(/^WEBVTT[^\n]*(?:\n|$)/i, '');
    const blocks = withoutHeader.split(/\n[ \t]*\n+/);

    for (const block of blocks) {
      const lines = block
        .split('\n')
        .map((l) => l.trimEnd())
        .filter((l) => l.length > 0);
      if (lines.length === 0) continue;
      if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/i.test(lines[0])) continue;

      const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
      if (timeLineIdx === -1) continue;

      const timeMatch = lines[timeLineIdx].match(
        /(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/,
      );
      if (!timeMatch) continue;

      const startSeconds = parseTimestampToSeconds(timeMatch[1]);
      const endSeconds = parseTimestampToSeconds(timeMatch[2]);
      const text = lines
        .slice(timeLineIdx + 1)
        .join('\n')
        .replace(/\{\\[^}]*\}/g, '')
        .replace(/<\/?[a-z][^>]*>/gi, '')
        .trim();

      if (text) {
        cues.push({ startSeconds, endSeconds, text });
      }
    }
  }

  cues.sort((a, b) => a.startSeconds - b.startSeconds);

  const vttLines = ['WEBVTT', ''];
  for (const cue of cues) {
    vttLines.push(`${formatVttTime(cue.startSeconds)} --> ${formatVttTime(cue.endSeconds)}`);
    vttLines.push(cue.text);
    vttLines.push('');
  }

  return {
    cues,
    vttContent: vttLines.join('\n'),
  };
}

export function createVttBlobUrl(vttContent: string): string {
  const blob = new Blob([vttContent], { type: 'text/vtt;charset=utf-8' });
  return URL.createObjectURL(blob);
}

export async function fetchAndParseSubtitle(
  url: string,
  cors?: CorsConfig,
): Promise<{ cues: SubtitleCue[]; vttBlobUrl: string }> {
  const finalUrl = applyCorsProxy(url, cors);
  const res = await fetch(finalUrl);
  if (!res.ok) {
    throw new Error(`Falha ao baixar legenda (HTTP ${res.status})`);
  }
  const buffer = await res.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let text: string;
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = new TextDecoder('utf-16le').decode(buffer);
  } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    text = new TextDecoder('utf-16be').decode(buffer);
  } else {
    text = new TextDecoder('utf-8').decode(buffer);
    if (text.includes('\uFFFD')) {
      // Fallback to Windows-1252 / ISO-8859-1 common in PT-BR SRT files
      text = new TextDecoder('windows-1252').decode(buffer);
    }
  }
  const { cues, vttContent } = parseSubtitleText(text);
  return {
    cues,
    vttBlobUrl: createVttBlobUrl(vttContent),
  };
}

export interface SubtitleCandidate {
  id: string;
  lang?: string;
  url?: string;
  addonName?: string;
}

export function findPreferredSubtitle<T extends SubtitleCandidate>(
  subtitles: T[],
  prefLang?: AutoSubtitleLanguage,
): T | undefined {
  if (!prefLang || prefLang === 'off' || subtitles.length === 0) return undefined;
  const playable = subtitles.filter((s) => Boolean(s.url));
  if (playable.length === 0) return undefined;

  const scoreSub = (sub: T): number => {
    const raw = `${sub.lang ?? ''} ${sub.id ?? ''}`.toLowerCase();
    if (prefLang === 'pob') {
      if (/\b(pob|pb|pt-?br|ptbr)\b|brazil|brasil/.test(raw)) return 100;
      if (/\b(por|pt)\b|portugu/.test(raw)) return 60;
      return 0;
    }
    if (prefLang === 'por') {
      if (/\b(pt-?pt|por)\b|portugal/.test(raw)) return 100;
      if (/\bpt\b|portugu/.test(raw)) return 75;
      if (/\b(pob|pb|pt-?br)\b/.test(raw)) return 40;
      return 0;
    }
    if (prefLang === 'eng') {
      if (/\b(eng|en|en-?us|en-?gb)\b|english/.test(raw)) return 100;
      return 0;
    }
    if (prefLang === 'spa') {
      if (/\b(spa|es|es-?la|latino)\b|spanish|espa[nñ]ol/.test(raw)) return 100;
      return 0;
    }
    return 0;
  };

  let best: T | undefined;
  let bestScore = 0;
  for (const sub of playable) {
    const score = scoreSub(sub);
    if (score > bestScore) {
      bestScore = score;
      best = sub;
    }
  }
  return best;
}
