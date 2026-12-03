import { useEffect, useMemo, useState } from 'react';
import { Compass, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAddonCatalog, useBrowsableCatalogs } from '../hooks/useStremioQueries';
import { MediaCard } from '../components/media/MediaCard';

export function DiscoverPage() {
  const catalogs = useBrowsableCatalogs();
  const [selectedType, setSelectedType] = useState<string>('all');
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [selectedGenre, setSelectedGenre] = useState<string>('');
  const [skip, setSkip] = useState(0);
  const [skipStack, setSkipStack] = useState<number[]>([]);

  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    catalogs.forEach((c) => set.add(c.type));
    return Array.from(set);
  }, [catalogs]);

  const filteredCatalogs = useMemo(
    () =>
      selectedType === 'all'
        ? catalogs
        : catalogs.filter((c) => c.type === selectedType),
    [catalogs, selectedType],
  );

  useEffect(() => {
    if (filteredCatalogs.length > 0) {
      const stillValid = filteredCatalogs.some(
        (c) => `${c.addon.id}::${c.type}::${c.id}` === selectedKey,
      );
      if (!stillValid) {
        const first = filteredCatalogs[0];
        setSelectedKey(`${first.addon.id}::${first.type}::${first.id}`);
        setSelectedGenre('');
        setSkip(0);
        setSkipStack([]);
      }
    }
  }, [filteredCatalogs, selectedKey]);

  const activeCatalog = useMemo(
    () =>
      filteredCatalogs.find(
        (c) => `${c.addon.id}::${c.type}::${c.id}` === selectedKey,
      ) ?? filteredCatalogs[0],
    [filteredCatalogs, selectedKey],
  );

  const extra = useMemo(() => {
    const obj: Record<string, string | number | undefined> = {};
    if (selectedGenre) obj.genre = selectedGenre;
    if (skip > 0 && activeCatalog?.supportsSkip) obj.skip = skip;
    return obj;
  }, [selectedGenre, skip, activeCatalog?.supportsSkip]);

  const { data, isLoading, isFetching } = useAddonCatalog(
    activeCatalog?.addon,
    activeCatalog?.type ?? 'movie',
    activeCatalog?.id ?? 'top',
    extra,
    Boolean(activeCatalog),
  );

  const metas = data?.metas ?? [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 space-y-6">
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-3">
            <Compass className="w-7 h-7 text-violet-400" />
            Descobrir
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Navegue pelos catálogos, gêneros e coleções de todos os seus addons ativos.
          </p>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 nv-surface rounded-2xl p-4">
          <div className="flex items-center gap-1.5 bg-[#09090B] p-1 rounded-xl border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setSelectedType('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                selectedType === 'all' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Todos
            </button>
            {availableTypes.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setSelectedType(type)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  selectedType === type ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {type === 'movie' ? 'Filmes' : type === 'series' ? 'Séries' : type}
              </button>
            ))}
          </div>

          {filteredCatalogs.length > 0 && (
            <select
              value={selectedKey}
              onChange={(e) => {
                setSelectedKey(e.target.value);
                setSelectedGenre('');
                setSkip(0);
                setSkipStack([]);
              }}
              className="px-3.5 py-2 rounded-xl bg-[#09090B] border border-white/10 text-xs sm:text-sm text-white focus:outline-none focus:border-violet-500"
            >
              {filteredCatalogs.map((c) => {
                const key = `${c.addon.id}::${c.type}::${c.id}`;
                return (
                  <option key={key} value={key}>
                    {c.addon.manifest.name} — {c.name} ({c.type})
                  </option>
                );
              })}
            </select>
          )}

          {activeCatalog && activeCatalog.genres.length > 0 && (
            <select
              value={selectedGenre}
              onChange={(e) => {
                setSelectedGenre(e.target.value);
                setSkip(0);
                setSkipStack([]);
              }}
              className="px-3.5 py-2 rounded-xl bg-[#09090B] border border-white/10 text-xs sm:text-sm text-white focus:outline-none focus:border-violet-500"
            >
              <option value="">Todos os gêneros</option>
              {activeCatalog.genres.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Results Grid */}
      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i} className="rounded-2xl bg-[#121216] aspect-[2/3] animate-pulse" />
          ))}
        </div>
      ) : metas.length === 0 ? (
        <div className="nv-surface rounded-2xl p-12 text-center text-zinc-400 text-sm">
          Nenhum título encontrado neste catálogo/filtro.
        </div>
      ) : (
        <>
          <div
            className={`grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4 transition-opacity ${
              isFetching ? 'opacity-65' : 'opacity-100'
            }`}
          >
            {metas.map((item) => (
              <MediaCard
                key={`${item.type}-${item.id}`}
                item={{ ...item, type: item.type || activeCatalog?.type || 'movie' }}
              />
            ))}
          </div>

          {activeCatalog?.supportsSkip && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={skip === 0 && skipStack.length === 0}
                onClick={() => {
                  const prevSkip = skipStack[skipStack.length - 1] ?? 0;
                  setSkipStack((stack) => stack.slice(0, -1));
                  setSkip(prevSkip);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-sm text-white"
              >
                <ChevronLeft className="w-4 h-4" /> Anterior
              </button>
              <span className="text-xs text-zinc-400">Página {skipStack.length + 1}</span>
              <button
                type="button"
                disabled={metas.length < 20}
                onClick={() => {
                  setSkipStack((stack) => [...stack, skip]);
                  setSkip((s) => s + metas.length);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-35 text-sm text-white"
              >
                Próxima <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
