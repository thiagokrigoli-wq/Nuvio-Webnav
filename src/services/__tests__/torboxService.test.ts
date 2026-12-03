import { describe, expect, it } from 'vitest';
import { selectBestTorrentFile } from '../torboxService';

describe('torboxService.selectBestTorrentFile', () => {
  it('matches exact S01E01 without confusing it with S01E10 or S01E11', () => {
    const files = [
      { id: 1, name: 'Show.S01E10.1080p.mkv', size: 1_500_000_000 },
      { id: 2, name: 'Show.S01E11.1080p.mkv', size: 1_600_000_000 },
      { id: 3, name: 'Show.S01E01.1080p.mkv', size: 1_400_000_000 },
    ];

    const picked = selectBestTorrentFile(files, { infoHash: 'abc' }, 1, 1);
    expect(picked?.id).toBe(3);

    const picked10 = selectBestTorrentFile(files, { infoHash: 'abc' }, 1, 10);
    expect(picked10?.id).toBe(1);
  });

  it('prefers explicit fileIdx and behaviorHints.filename when matching a video file', () => {
    const files = [
      { id: 10, name: 'Poster.jpg', size: 100_000 },
      { id: 11, name: 'Sample.mp4', size: 15_000_000 },
      { id: 12, name: 'Movie.2024.1080p.mp4', size: 2_500_000_000 },
    ];

    expect(selectBestTorrentFile(files, { fileIdx: 11 })?.id).toBe(11);
    expect(
      selectBestTorrentFile(files, {
        behaviorHints: { filename: 'Movie.2024.1080p.mp4' },
      })?.id,
    ).toBe(12);
  });

  it('falls back to largest video file avoiding non-video extras and small samples', () => {
    const files = [
      { id: 1, name: 'Cover.jpg', size: 5_000_000_000 },
      { id: 2, name: 'sample.mkv', size: 20_000_000 },
      { id: 3, name: 'MainFeature.mkv', size: 3_200_000_000 },
    ];

    expect(selectBestTorrentFile(files, {})?.id).toBe(3);
  });
});
