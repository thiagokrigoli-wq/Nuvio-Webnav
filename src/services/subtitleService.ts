import { applyCorsProxy, type CorsConfig } from './stremioClient';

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
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/**
 * Converts SRT, ASS/SSA (basic Dialogue extraction), or VTT text into normalized cues and WebVTT string.
 */
export function parseSubtitleText(rawText: string): {
  cues: SubtitleCue[];
  vttContent: string;
} {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const cues: SubtitleCue[] = [];

  if (/^\[Script Info\]/im.test(cleaned)) {
    // Basic ASS/SSA parser
    const lines = cleaned.split('\n');
    for (const line of lines) {
      if (!line.startsWith('Dialogue:')) continue;
      const payload = line.slice('Dialogue:'.length).trim();
      const cols = payload.split(',');
      if (cols.length < 10) continue;
      const startSeconds = parseTimestampToSeconds(cols[1]);
      const endSeconds = parseTimestampToSeconds(cols[2]);
      const rawDialogue = cols.slice(9).join(',');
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
    const withoutHeader = cleaned.replace(/^WEBVTT[^\n]*\n+/i, '');
    const blocks = withoutHeader.split(/\n{2,}/);

    for (const block of blocks) {
      const lines = block
        .split('\n')
        .map((l) => l.trimEnd())
        .filter((l) => l.length > 0);
      if (lines.length === 0) continue;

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
        .replace(/<[^>]+>/g, '')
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
  let text = new TextDecoder('utf-8').decode(buffer);
  if (text.includes('\uFFFD')) {
    // Fallback to Windows-1252 / ISO-8859-1 common in PT-BR SRT files
    text = new TextDecoder('windows-1252').decode(buffer);
  }
  const { cues, vttContent } = parseSubtitleText(text);
  return {
    cues,
    vttBlobUrl: createVttBlobUrl(vttContent),
  };
}
