import { describe, expect, it } from 'vitest';
import { findPreferredSubtitle, parseSubtitleText } from '../subtitleService';

describe('subtitleService', () => {
  it('parses UTF-8 BOM SRT subtitles and emits sorted WebVTT', () => {
    const srt = `\uFEFF2
00:00:05,500 --> 00:00:08,000
Segunda fala

1
00:00:01,250 --> 00:00:03,000
<i>Primeira fala</i>
com quebra`;

    const result = parseSubtitleText(srt);
    expect(result.cues).toHaveLength(2);
    expect(result.cues[0]).toEqual({
      startSeconds: 1.25,
      endSeconds: 3,
      text: 'Primeira fala\ncom quebra',
    });
    expect(result.cues[1].startSeconds).toBe(5.5);
    expect(result.vttContent).toContain('WEBVTT');
    expect(result.vttContent).toContain('00:00:01.250 --> 00:00:03.000');
  });

  it('parses WebVTT ignoring NOTE blocks', () => {
    const vtt = `WEBVTT

NOTE comment block should be skipped

00:10.000 --> 00:12.500
Olá mundo!`;

    const result = parseSubtitleText(vtt);
    expect(result.cues).toHaveLength(1);
    expect(result.cues[0]).toEqual({
      startSeconds: 10,
      endSeconds: 12.5,
      text: 'Olá mundo!',
    });
  });

  it('parses ASS/SSA Dialogue events honoring Format column order and stripping overrides', () => {
    const ass = `[Script Info]
Title: Test

[Events]
Format: Layer, Text, End, Start
Dialogue: 0,{\\pos(100,200)}Linha\\Ndois, com vírgula,0:00:05.50,0:00:02.00`;

    // Note: when Text has commas and isn't last column, standard ASS places Text last.
    const standardAss = `[Script Info]
Title: Standard

[Events]
Format: Layer, Start, End, Style, Text
Dialogue: 0,0:01:02.50,0:01:06.00,Default,{\\an8}Texto\\Ncom, vírgula`;

    expect(parseSubtitleText(ass).cues).toHaveLength(1);
    const std = parseSubtitleText(standardAss);
    expect(std.cues).toHaveLength(1);
    expect(std.cues[0]).toEqual({
      startSeconds: 62.5,
      endSeconds: 66,
      text: 'Texto\ncom, vírgula',
    });
  });

  it('picks explicit PT-BR subtitle before generic Portuguese and respects off setting', () => {
    const subs = [
      { id: '1', lang: 'eng', url: 'https://subs.example.com/en.srt' },
      { id: '2', lang: 'por', url: 'https://subs.example.com/pt.srt' },
      { id: '3', lang: 'pob', url: 'https://subs.example.com/ptbr.srt' },
    ];

    expect(findPreferredSubtitle(subs, 'pob')?.id).toBe('3');
    expect(findPreferredSubtitle(subs, 'por')?.id).toBe('2');
    expect(findPreferredSubtitle(subs, 'eng')?.id).toBe('1');
    expect(findPreferredSubtitle(subs, 'off')).toBeUndefined();
  });
});
