import { useMemo } from 'react';
import type { SubtitleCue } from '../../services/subtitleService';
import type { SubtitleSettings } from '../../types/app';

interface SubtitleOverlayProps {
  cues: SubtitleCue[];
  currentTime: number;
  settings: SubtitleSettings;
  controlsVisible: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2) || '00', 16);
  const g = parseInt(clean.slice(2, 4) || '00', 16);
  const b = parseInt(clean.slice(4, 6) || '00', 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function SubtitleOverlay({
  cues,
  currentTime,
  settings,
  controlsVisible,
}: SubtitleOverlayProps) {
  const adjustedTime = currentTime - settings.delayMs / 1000;

  const activeCues = useMemo(() => {
    if (cues.length === 0) return [];
    return cues.filter((c) => adjustedTime >= c.startSeconds && adjustedTime <= c.endSeconds);
  }, [cues, adjustedTime]);

  if (activeCues.length === 0) return null;

  return (
    <div
      className={`pointer-events-none absolute left-0 right-0 z-20 flex flex-col items-center px-6 text-center transition-all duration-200 ${
        controlsVisible ? 'bottom-24 sm:bottom-28' : 'bottom-8 sm:bottom-12'
      }`}
    >
      <div
        className="max-w-3xl px-3.5 py-1.5 rounded-lg whitespace-pre-line leading-snug font-medium"
        style={{
          fontSize: `${settings.fontSize}px`,
          color: settings.textColor,
          backgroundColor: hexToRgba(settings.backgroundColor, settings.backgroundOpacity),
          textShadow:
            settings.edgeStyle === 'shadow'
              ? '0 2px 6px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.9)'
              : settings.edgeStyle === 'outline'
                ? '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
                : 'none',
        }}
      >
        {activeCues.map((c, idx) => (
          <div key={idx}>{c.text}</div>
        ))}
      </div>
    </div>
  );
}
