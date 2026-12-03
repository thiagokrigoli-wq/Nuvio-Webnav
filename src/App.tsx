import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAppStore } from './store/useAppStore';
import { consumeInfuseCallbackFromLocation } from './utils/infuseCallback';
import { AppShell } from './components/layout/AppShell';
import { ProfilesPage } from './pages/ProfilesPage';
import { HomePage } from './pages/HomePage';
import { DiscoverPage } from './pages/DiscoverPage';
import { SearchPage } from './pages/SearchPage';
import { LibraryPage } from './pages/LibraryPage';
import { AddonsPage } from './pages/AddonsPage';
import { SettingsPage } from './pages/SettingsPage';
import { DetailsPage } from './pages/DetailsPage';
import { WatchPage } from './pages/WatchPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        if (failureCount >= 1) return false;
        const err = error as { status?: number; noRetry?: boolean; name?: string } | null;
        if (!err || err.noRetry || err.name === 'AbortError') return false;
        if (err.status && err.status >= 400 && err.status < 500) return false;
        if (error instanceof TypeError) return false;
        return true;
      },
      refetchOnWindowFocus: false,
    },
  },
});

function formatShortPos(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function AppContent() {
  const navigate = useNavigate();
  const initialized = useAppStore((s) => s.initialized);
  const profileSelectedThisSession = useAppStore((s) => s.profileSelectedThisSession);
  const activeProfileId = useAppStore((s) => s.activeProfileId);
  const init = useAppStore((s) => s.init);
  const upsertWatchHistory = useAppStore((s) => s.upsertWatchHistory);
  const pushToast = useAppStore((s) => s.pushToast);

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    if (!initialized || !profileSelectedThisSession) return;
    const cb = consumeInfuseCallbackFromLocation();
    if (!cb) return;

    if (cb.profileId && activeProfileId && cb.profileId !== activeProfileId) {
      pushToast('Callback do Infuse ignorado porque outro perfil foi selecionado.', 'info');
      return;
    }

    void upsertWatchHistory({
      id: cb.metaId,
      type: cb.type,
      name: cb.name,
      poster: cb.poster,
      background: cb.background,
      season: cb.season,
      episode: cb.episode,
      episodeTitle: cb.episodeTitle,
      videoId: cb.videoId,
      streamUrl: cb.streamUrl,
      streamName: cb.streamName,
      streamSourceVerified: Boolean(cb.streamUrl),
      currentTime: cb.position,
      duration: cb.duration,
      completed: cb.completed,
    });

    pushToast(`Progresso do Infuse salvo em ${formatShortPos(cb.position)}`, 'success');
    navigate(`/details/${encodeURIComponent(cb.type)}/${encodeURIComponent(cb.metaId)}`, {
      replace: true,
      state: {
        season: cb.season,
        episode: cb.episode,
        autoFocusStreams: true,
      },
    });
  }, [initialized, profileSelectedThisSession, activeProfileId, upsertWatchHistory, pushToast, navigate]);

  if (!initialized) {
    return (
      <div className="min-h-screen bg-[#09090B] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-cyan-500 flex items-center justify-center animate-pulse shadow-2xl shadow-violet-600/30">
            <span className="font-display font-extrabold text-white text-xl">N</span>
          </div>
          <span className="text-xs text-zinc-400 tracking-wide">Inicializando Nuvio Web...</span>
        </div>
      </div>
    );
  }

  if (!profileSelectedThisSession) {
    return <ProfilesPage />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/discover" element={<DiscoverPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/addons" element={<AddonsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/profiles" element={<ProfilesPage />} />
        <Route path="/details/:type/:id" element={<DetailsPage />} />
        <Route path="/watch/:type/:id" element={<WatchPage />} />
        <Route path="/watch/:type/:id/:season/:episode" element={<WatchPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <AppContent />
      </HashRouter>
    </QueryClientProvider>
  );
}

export default App;
