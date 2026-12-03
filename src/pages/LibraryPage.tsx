import { useState } from 'react';
import { Bookmark, Clock } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { MediaCard } from '../components/media/MediaCard';
import { ContinueWatchingCard } from '../components/media/ContinueWatchingCard';

export function LibraryPage() {
  const library = useAppStore((s) => s.profileData.library);
  const history = useAppStore((s) => s.profileData.history);
  const [tab, setTab] = useState<'favorites' | 'history'>('favorites');
  const [filterType, setFilterType] = useState<'all' | 'movie' | 'series'>('all');

  const filteredLibrary = library.filter((item) =>
    filterType === 'all' ? true : item.type === filterType,
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-3">
            <Bookmark className="w-7 h-7 text-violet-400" />
            Biblioteca
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Seus favoritos salvos e histórico recente do perfil ativo.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-[#121216] p-1 rounded-xl border border-white/[0.08] self-start">
          <button
            type="button"
            onClick={() => setTab('favorites')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'favorites' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" /> Favoritos ({library.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'history' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" /> Histórico ({history.length})
          </button>
        </div>
      </div>

      {tab === 'favorites' ? (
        <div className="space-y-5">
          <div className="flex gap-2">
            {(['all', 'movie', 'series'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  filterType === t
                    ? 'bg-white text-black border-white'
                    : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:bg-white/[0.08]'
                }`}
              >
                {t === 'all' ? 'Todos' : t === 'movie' ? 'Filmes' : 'Séries'}
              </button>
            ))}
          </div>

          {filteredLibrary.length === 0 ? (
            <div className="nv-surface rounded-2xl p-12 text-center text-zinc-400 text-sm">
              Sua lista de favoritos está vazia. Adicione filmes e séries a partir da tela de detalhes.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-4">
              {filteredLibrary.map((item) => (
                <MediaCard
                  key={`${item.type}-${item.id}`}
                  item={{
                    id: item.id,
                    type: item.type,
                    name: item.name,
                    poster: item.poster,
                    background: item.background,
                    releaseInfo: item.releaseInfo,
                    imdbRating: item.imdbRating,
                    genres: item.genres,
                  }}
                />
              ))}
            </div>
          )}
        </div>
      ) : history.length === 0 ? (
        <div className="nv-surface rounded-2xl p-12 text-center text-zinc-400 text-sm">
          Nenhum histórico de reprodução registrado neste perfil ainda.
        </div>
      ) : (
        <div className="flex flex-wrap gap-4">
          {history.map((item) => (
            <ContinueWatchingCard key={`${item.id}-${item.videoId ?? 'movie'}`} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
