import { useNavigate } from 'react-router-dom';
import { Play, X } from 'lucide-react';
import type { WatchHistoryItem } from '../../types/app';
import { useAppStore } from '../../store/useAppStore';
import { useMetaDetail } from '../../hooks/useStremioQueries';
import { enterImmersivePlayerMode } from '../../utils/fullscreen';

export function ContinueWatchingCard({ item }: { item: WatchHistoryItem }) {
  const navigate = useNavigate();
  const removeWatchHistory = useAppStore((s) => s.removeWatchHistory);

  const needsHydration = !item.poster || item.name === item.id;
  const { data: meta } = useMetaDetail(
    needsHydration ? item.type : undefined,
    needsHydration ? item.id : undefined,
  );

  const displayName = meta?.name ?? item.name;
  const displayImage = item.background || item.poster || meta?.background || meta?.poster;

  const handleResume = () => {
    if (item.streamUrl) {
      void enterImmersivePlayerMode();
    }
    const watchPath =
      item.type === 'series' && item.season !== undefined && item.episode !== undefined
        ? `/watch/${encodeURIComponent(item.type)}/${encodeURIComponent(item.id)}/${item.season}/${item.episode}`
        : `/watch/${encodeURIComponent(item.type)}/${encodeURIComponent(item.id)}`;

    navigate(watchPath, {
      state: {
        streamUrl: item.streamUrl,
        streamName: item.streamName,
        filename: item.streamFilename,
        streamDescription: item.streamDescription,
        preferredAddonId: item.addonId,
        preferredAddonName: item.addonName,
        videoId: item.videoId,
        resumeTime: item.currentTime,
        fromContinueWatching: true,
      },
    });
  };

  const remainingMin =
    item.duration > item.currentTime
      ? Math.max(1, Math.round((item.duration - item.currentTime) / 60))
      : null;

  return (
    <div className="group relative w-[270px] sm:w-[300px] shrink-0 rounded-2xl overflow-hidden bg-[#121216] border border-white/[0.08] hover:border-violet-500/50 transition-all shadow-xl">
      <button
        type="button"
        data-nav-item
        onClick={handleResume}
        className="nv-focusable w-full text-left block"
      >
        <div className="relative aspect-video bg-zinc-900 overflow-hidden">
          {displayImage ? (
            <img
              src={displayImage}
              alt={displayName}
              loading="lazy"
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-violet-950 to-zinc-900" />
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-black/30 to-transparent" />

          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <div className="w-12 h-12 rounded-full bg-white/95 text-black flex items-center justify-center shadow-2xl">
              <Play className="w-5 h-5 fill-black ml-0.5" />
            </div>
          </div>

          <div className="absolute bottom-2.5 left-3 right-3">
            <p className="text-sm font-semibold text-white truncate">{displayName}</p>
            <div className="flex items-center justify-between text-[11px] text-zinc-300 mt-0.5">
              <span className="truncate">
                {item.season !== undefined && item.episode !== undefined
                  ? `T${item.season} • E${item.episode}${item.episodeTitle ? ` — ${item.episodeTitle}` : ''}`
                  : 'Continuar filme'}
              </span>
              {remainingMin !== null && <span className="shrink-0 ml-2 text-zinc-400">{remainingMin}m rest.</span>}
            </div>
          </div>

          {/* Progress Bar */}
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/15">
            <div
              className="h-full bg-gradient-to-r from-violet-500 to-cyan-400"
              style={{ width: `${Math.min(100, Math.max(4, item.progress))}%` }}
            />
          </div>
        </div>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void removeWatchHistory(item.id);
        }}
        title="Remover do histórico"
        aria-label="Remover do histórico"
        className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-zinc-300 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity border border-white/10"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
