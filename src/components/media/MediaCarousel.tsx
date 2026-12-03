import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { InstalledAddon } from '../../types/app';
import { useAddonCatalog } from '../../hooks/useStremioQueries';
import { MediaCard } from './MediaCard';

interface MediaCarouselProps {
  title: string;
  subtitle?: string;
  addon: InstalledAddon;
  type: string;
  catalogId: string;
}

export function MediaCarousel({ title, subtitle, addon, type, catalogId }: MediaCarouselProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { data, isLoading, isError } = useAddonCatalog(addon, type, catalogId, undefined, isVisible);
  const metas = data?.metas ?? [];

  const scrollByAmount = (dir: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const offset = Math.round(el.clientWidth * 0.78) * (dir === 'left' ? -1 : 1);
    el.scrollBy({ left: offset, behavior: 'smooth' });
  };

  if (isError || (!isLoading && isVisible && metas.length === 0)) {
    return null;
  }

  return (
    <section ref={containerRef} className="space-y-3">
      <div className="flex items-end justify-between px-4 sm:px-8">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-zinc-500 mt-0.5">{subtitle}</p>}
        </div>

        <div className="hidden sm:flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollByAmount('left')}
            className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 transition-colors"
            aria-label="Rolar para esquerda"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollByAmount('right')}
            className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 transition-colors"
            aria-label="Rolar para direita"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar px-4 sm:px-8 pb-2 scroll-smooth"
      >
        {isLoading || !isVisible
          ? Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="w-[148px] sm:w-[176px] shrink-0 rounded-2xl bg-[#121216] border border-white/[0.05] overflow-hidden animate-pulse"
              >
                <div className="aspect-[2/3] bg-zinc-800/60" />
                <div className="p-3 space-y-2">
                  <div className="h-3.5 bg-zinc-800 rounded w-3/4" />
                  <div className="h-2.5 bg-zinc-800/70 rounded w-1/2" />
                </div>
              </div>
            ))
          : metas.slice(0, 24).map((item) => (
              <div key={`${item.type}-${item.id}`} className="w-[148px] sm:w-[176px] shrink-0">
                <MediaCard item={{ ...item, type: item.type || type }} />
              </div>
            ))}
      </div>
    </section>
  );
}
