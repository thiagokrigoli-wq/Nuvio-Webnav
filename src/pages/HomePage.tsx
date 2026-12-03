import { useMemo } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useAddonCatalog, useBrowsableCatalogs } from '../hooks/useStremioQueries';
import { HeroBanner } from '../components/media/HeroBanner';
import { ContinueWatchingCard } from '../components/media/ContinueWatchingCard';
import { MediaCarousel } from '../components/media/MediaCarousel';
import { Link } from 'react-router-dom';
import { Puzzle } from 'lucide-react';

export function HomePage() {
  const history = useAppStore((s) => s.profileData.history);
  const catalogs = useBrowsableCatalogs();

  const primaryCatalog = useMemo(
    () => catalogs.find((c) => c.type === 'movie') ?? catalogs[0],
    [catalogs],
  );

  const { data: heroCatalogData } = useAddonCatalog(
    primaryCatalog?.addon,
    primaryCatalog?.type ?? 'movie',
    primaryCatalog?.id ?? 'top',
    undefined,
    Boolean(primaryCatalog),
  );

  const continueWatching = useMemo(() => {
    const seenIds = new Set<string>();
    const list = [];
    for (const h of history) {
      if (h.completed || h.progress <= 1) continue;
      if (seenIds.has(h.id)) continue;
      seenIds.add(h.id);
      list.push(h);
    }
    return list;
  }, [history]);

  if (catalogs.length === 0) {
    return (
      <div className="min-h-[80vh] flex flex-col items-center justify-center px-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-violet-600/15 border border-violet-500/30 flex items-center justify-center">
          <Puzzle className="w-8 h-8 text-violet-400" />
        </div>
        <h1 className="font-display text-2xl font-bold text-white">Nenhum catálogo ativo</h1>
        <p className="text-sm text-zinc-400 max-w-md">
          Ative ou instale um addon compatível com catálogos (como o Cinemeta) para preencher a tela inicial.
        </p>
        <Link
          to="/addons"
          className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors"
        >
          Ir para Addons
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-10">
      <HeroBanner items={heroCatalogData?.metas ?? []} />

      {continueWatching.length > 0 && (
        <section className="space-y-3">
          <div className="px-4 sm:px-8">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
              Continuar Assistindo
            </h2>
          </div>
          <div className="flex gap-4 overflow-x-auto no-scrollbar px-4 sm:px-8 pb-2">
            {continueWatching.map((item) => (
              <ContinueWatchingCard key={`${item.id}-${item.videoId ?? 'movie'}`} item={item} />
            ))}
          </div>
        </section>
      )}

      {catalogs.map((cat, idx) => {
        const typeLabel =
          cat.type === 'movie' ? 'Filmes' : cat.type === 'series' ? 'Séries' : cat.type;
        const displayTitle =
          idx === 0
            ? `Em Alta • ${typeLabel}`
            : `${cat.name} • ${typeLabel}`;
        return (
          <MediaCarousel
            key={`${cat.addon.id}-${cat.type}-${cat.id}`}
            title={displayTitle}
            subtitle={cat.addon.manifest.name}
            addon={cat.addon}
            type={cat.type}
            catalogId={cat.id}
          />
        );
      })}
    </div>
  );
}
