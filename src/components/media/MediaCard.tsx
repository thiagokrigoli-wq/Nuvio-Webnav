import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star, Film, Tv } from 'lucide-react';
import type { StremioMetaPreview } from '../../types/stremio';

interface MediaCardProps {
  item: StremioMetaPreview;
  progress?: number;
}

export function MediaCard({ item, progress }: MediaCardProps) {
  const navigate = useNavigate();
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [item.poster]);

  const handleOpen = () => {
    navigate(`/details/${encodeURIComponent(item.type)}/${encodeURIComponent(item.id)}`);
  };

  return (
    <button
      type="button"
      data-nav-item
      onClick={handleOpen}
      className="nv-focusable group relative flex flex-col text-left w-full rounded-2xl overflow-hidden bg-[#121216] border border-white/[0.07] hover:border-violet-500/50 transition-all duration-200 hover:-translate-y-1 shadow-lg hover:shadow-violet-950/30"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
        {item.poster && !imgFailed ? (
          <img
            src={item.poster}
            alt={item.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-zinc-600 p-4 text-center">
            {item.type === 'series' ? <Tv className="w-8 h-8 mb-2" /> : <Film className="w-8 h-8 mb-2" />}
            <span className="text-xs line-clamp-2">{item.name}</span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-transparent to-transparent opacity-80" />

        {item.imdbRating && (
          <div className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-md border border-white/10 flex items-center gap-1 text-[11px] font-semibold text-amber-300">
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
            {item.imdbRating}
          </div>
        )}

        {typeof progress === 'number' && progress > 0 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/15">
            <div
              className="h-full bg-gradient-to-r from-violet-500 to-cyan-400"
              style={{ width: `${Math.min(100, progress)}%` }}
            />
          </div>
        )}
      </div>

      <div className="p-3 space-y-0.5">
        <h3 className="text-sm font-semibold text-zinc-100 group-hover:text-white truncate">
          {item.name}
        </h3>
        <div className="flex items-center gap-2 text-[11px] text-zinc-400">
          <span className="uppercase tracking-wider text-zinc-500">
            {item.type === 'series' ? 'Série' : item.type === 'movie' ? 'Filme' : item.type}
          </span>
          {(item.releaseInfo || item.year) && (
            <>
              <span>•</span>
              <span>{item.releaseInfo || item.year}</span>
            </>
          )}
        </div>
      </div>
    </button>
  );
}
