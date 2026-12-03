import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Play, Info, Star, ChevronLeft, ChevronRight } from 'lucide-react';
import type { StremioMetaPreview } from '../../types/stremio';
import { useMetaDetail } from '../../hooks/useStremioQueries';

export function HeroBanner({
  items,
  isLoading = false,
}: {
  items: StremioMetaPreview[];
  isLoading?: boolean;
}) {
  const navigate = useNavigate();
  const featured = items.slice(0, 6);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (featured.length > 0 && index >= featured.length) {
      setIndex(0);
    }
  }, [featured.length, index]);

  useEffect(() => {
    if (featured.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % featured.length);
    }, 8500);
    return () => clearInterval(timer);
  }, [featured.length]);

  const current = featured[index];
  const { data: fullMeta } = useMetaDetail(current?.type, current?.id);

  const [bgFailed, setBgFailed] = useState(false);
  const [posterFallbackFailed, setPosterFallbackFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const displayMeta = fullMeta ?? current;
  const primaryBackdrop = displayMeta?.background || displayMeta?.poster;
  const fallbackPoster =
    displayMeta?.background && displayMeta?.poster && displayMeta.poster !== displayMeta.background
      ? displayMeta.poster
      : undefined;

  useEffect(() => {
    setBgFailed(false);
    setPosterFallbackFailed(false);
    setLogoFailed(false);
  }, [current?.id, primaryBackdrop, displayMeta?.logo]);

  if (!current) {
    if (!isLoading) return null;
    return (
      <div className="relative h-[58vh] min-h-[420px] max-h-[680px] w-full bg-[#121216] animate-pulse" />
    );
  }

  const activeBackdrop = !bgFailed
    ? primaryBackdrop
    : !posterFallbackFailed
      ? fallbackPoster
      : undefined;
  const year = displayMeta.releaseInfo || displayMeta.year;

  return (
    <section className="relative h-[62vh] min-h-[440px] max-h-[700px] w-full overflow-hidden bg-[#09090B]">
      <AnimatePresence mode="wait">
        <motion.div
          key={`${current.type}-${current.id}`}
          initial={{ opacity: 0, scale: 1.03 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.7 }}
          className="absolute inset-0 bg-gradient-to-br from-violet-950/35 via-[#121216] to-cyan-950/25"
        >
          {activeBackdrop && (
            <img
              src={activeBackdrop}
              alt={displayMeta.name}
              onError={() => {
                if (!bgFailed) setBgFailed(true);
                else setPosterFallbackFailed(true);
              }}
              className="w-full h-full object-cover object-center"
            />
          )}
          {/* Cinematic multi-stop gradients */}
          <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/55 to-black/25" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#09090B] via-[#09090B]/60 to-transparent" />
        </motion.div>
      </AnimatePresence>

      {/* Content */}
      <div className="relative z-10 h-full flex flex-col justify-end px-5 sm:px-10 pb-10 sm:pb-14 max-w-3xl">
        {displayMeta.logo && !logoFailed ? (
          <img
            src={displayMeta.logo}
            alt={displayMeta.name}
            onError={() => setLogoFailed(true)}
            className="max-h-20 sm:max-h-28 w-auto object-contain object-left mb-4 drop-shadow-2xl"
          />
        ) : (
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-white tracking-tight mb-3 drop-shadow-xl">
            {displayMeta.name}
          </h1>
        )}

        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm text-zinc-200 mb-3">
          <span className="px-2 py-0.5 rounded-md bg-violet-600/30 border border-violet-400/40 text-violet-200 font-semibold uppercase text-[11px]">
            {displayMeta.type === 'series' ? 'Série' : 'Filme'}
          </span>
          {year && <span className="font-medium text-zinc-200">{year}</span>}
          {displayMeta.imdbRating && (
            <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              {displayMeta.imdbRating}
            </span>
          )}
          {displayMeta.genres?.slice(0, 3).map((g) => (
            <span key={g} className="text-zinc-300">
              • {g}
            </span>
          ))}
        </div>

        {displayMeta.description && (
          <p className="text-sm sm:text-base text-zinc-300/95 line-clamp-3 leading-relaxed max-w-2xl mb-6">
            {displayMeta.description}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-nav-item
            onClick={() =>
              navigate(`/details/${encodeURIComponent(current.type)}/${encodeURIComponent(current.id)}`, {
                state: { autoFocusStreams: true },
              })
            }
            className="nv-focusable inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-white text-black font-bold text-sm hover:bg-zinc-200 transition-colors shadow-xl"
          >
            <Play className="w-4 h-4 fill-black" />
            Assistir
          </button>

          <button
            type="button"
            data-nav-item
            onClick={() =>
              navigate(`/details/${encodeURIComponent(current.type)}/${encodeURIComponent(current.id)}`)
            }
            className="nv-focusable inline-flex items-center gap-2 px-5 py-3 rounded-xl nv-glass text-white font-semibold text-sm hover:bg-white/15 transition-colors"
          >
            <Info className="w-4 h-4" />
            Detalhes
          </button>
        </div>
      </div>

      {/* Carousel Indicators & Arrows */}
      {featured.length > 1 && (
        <div className="absolute bottom-5 right-5 sm:right-10 z-20 flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            {featured.map((f, i) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Destaque ${i + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  i === index ? 'w-7 bg-white' : 'w-2 bg-white/30 hover:bg-white/60'
                }`}
              />
            ))}
          </div>
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev - 1 + featured.length) % featured.length)}
              className="p-1.5 rounded-full bg-black/50 hover:bg-black/80 border border-white/10 text-white"
              aria-label="Banner anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev + 1) % featured.length)}
              className="p-1.5 rounded-full bg-black/50 hover:bg-black/80 border border-white/10 text-white"
              aria-label="Próximo banner"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
