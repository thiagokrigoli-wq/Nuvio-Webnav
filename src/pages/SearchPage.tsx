import { useState } from 'react';
import { Search, Film, Tv, Loader2, X } from 'lucide-react';
import { useDebounce } from '../hooks/useDebounce';
import { useUnifiedSearch } from '../hooks/useStremioQueries';
import { MediaCard } from '../components/media/MediaCard';

export function SearchPage() {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 380);
  const { movies, series, others, isLoading, isFetching, totalTargets } =
    useUnifiedSearch(debouncedQuery);

  const hasQuery = debouncedQuery.trim().length >= 2;
  const totalResults = movies.length + series.length + others.length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 space-y-8">
      <div className="space-y-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-3">
          <Search className="w-7 h-7 text-violet-400" />
          Busca Unificada
        </h1>

        <div className="relative max-w-2xl">
          <Search className="w-5 h-5 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Buscar filmes e séries em ${totalTargets} catálogo(s) ativo(s)...`}
            autoFocus
            className="w-full pl-12 pr-12 py-3.5 rounded-2xl bg-[#121216] border border-white/10 text-base text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 shadow-xl"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-400 hover:text-white"
              aria-label="Limpar busca"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {!hasQuery ? (
        <div className="nv-surface rounded-2xl p-10 text-center text-zinc-400 text-sm">
          Digite pelo menos 2 caracteres para pesquisar simultaneamente em todos os addons ativos.
        </div>
      ) : isLoading ? (
        <div className="flex items-center justify-center py-20 gap-3 text-zinc-400">
          <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
          <span>Consultando catálogos dos addons...</span>
        </div>
      ) : totalResults === 0 ? (
        <div className="nv-surface rounded-2xl p-10 text-center text-zinc-400 text-sm">
          Nenhum resultado encontrado para <strong className="text-white">"{debouncedQuery}"</strong>.
        </div>
      ) : (
        <div className="space-y-10">
          {isFetching && (
            <p className="text-xs text-violet-300 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Atualizando resultados de outros addons...
            </p>
          )}

          {movies.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Film className="w-5 h-5 text-violet-400" />
                Filmes ({movies.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
                {movies.map((m) => (
                  <MediaCard key={`movie-${m.id}`} item={m} />
                ))}
              </div>
            </section>
          )}

          {series.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Tv className="w-5 h-5 text-cyan-400" />
                Séries ({series.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
                {series.map((s) => (
                  <MediaCard key={`series-${s.id}`} item={s} />
                ))}
              </div>
            </section>
          )}

          {others.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-lg font-bold text-white">
                Outros ({others.length})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
                {others.map((o) => (
                  <MediaCard key={`other-${o.id}`} item={o} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
