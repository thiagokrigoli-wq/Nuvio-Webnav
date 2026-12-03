import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAppStore } from './store/useAppStore';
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
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AppContent() {
  const initialized = useAppStore((s) => s.initialized);
  const profileSelectedThisSession = useAppStore((s) => s.profileSelectedThisSession);
  const init = useAppStore((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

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
