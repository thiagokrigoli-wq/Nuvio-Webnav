import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import {
  Home,
  Compass,
  Search,
  Bookmark,
  Puzzle,
  Settings,
  ChevronLeft,
  ChevronRight,
  Users,
  Cloud,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useKeyboardNav } from '../../hooks/useKeyboardNav';
import { ToastContainer } from '../ui/Toast';

const NAV_ITEMS = [
  { to: '/', label: 'Início', icon: Home, end: true },
  { to: '/discover', label: 'Descobrir', icon: Compass, end: false },
  { to: '/search', label: 'Buscar', icon: Search, end: false },
  { to: '/library', label: 'Biblioteca', icon: Bookmark, end: false },
  { to: '/addons', label: 'Addons', icon: Puzzle, end: false },
  { to: '/settings', label: 'Configurações', icon: Settings, end: false },
];

export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const profiles = useAppStore((s) => s.profiles);
  const activeProfileId = useAppStore((s) => s.activeProfileId);
  const nuvioSession = useAppStore((s) => s.nuvioSession);
  const switchProfileScreen = useAppStore((s) => s.switchProfileScreen);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const isWatchRoute = location.pathname.startsWith('/watch');

  useKeyboardNav(() => {
    if (location.pathname !== '/') {
      navigate(-1);
    }
  }, !isWatchRoute);

  if (isWatchRoute) {
    return (
      <div className="min-h-[100dvh] bg-[#09090B] text-zinc-100">
        {children}
        <ToastContainer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex">
      {/* Desktop Retractable Sidebar */}
      <aside
        className={`hidden md:flex flex-col fixed top-0 left-0 bottom-0 z-30 bg-[#0D0D11]/90 backdrop-blur-2xl border-r border-white/[0.07] transition-all duration-300 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[232px]'
        }`}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-white/[0.06]">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-3 overflow-hidden text-left"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-violet-600/25 shrink-0">
              <span className="font-display font-extrabold text-white text-lg">N</span>
            </div>
            {!sidebarCollapsed && (
              <div className="truncate">
                <span className="font-display font-bold text-white tracking-tight text-lg">Nuvio</span>
                <span className="ml-1.5 text-[10px] uppercase tracking-widest text-violet-400 font-semibold">
                  Web
                </span>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={toggleSidebar}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors"
            title={sidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
            aria-label={sidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              data-nav-item
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all nv-focusable ${
                  isActive
                    ? 'bg-gradient-to-r from-violet-600/25 to-cyan-500/10 text-white border border-violet-500/30 shadow-sm'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.05] border border-transparent'
                } ${sidebarCollapsed ? 'justify-center' : ''}`
              }
              title={sidebarCollapsed ? label : undefined}
            >
              <Icon className="w-5 h-5 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">{label}</span>}
            </NavLink>
          ))}
        </nav>

        {/* Active Profile Switcher */}
        <div className="p-3 border-t border-white/[0.06]">
          <button
            type="button"
            data-nav-item
            onClick={switchProfileScreen}
            className={`w-full flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.06] transition-colors nv-focusable ${
              sidebarCollapsed ? 'justify-center' : ''
            }`}
            title="Trocar de perfil"
          >
            {activeProfile?.avatarUrl ? (
              <img
                src={activeProfile.avatarUrl}
                alt={activeProfile.name}
                className="w-9 h-9 rounded-xl object-cover shrink-0 shadow-md"
              />
            ) : (
              <div
                className={`w-9 h-9 rounded-xl ${
                  activeProfile?.avatarHex ? '' : `bg-gradient-to-br ${activeProfile?.avatarColor ?? 'from-violet-600 to-indigo-600'}`
                } flex items-center justify-center text-base shrink-0 shadow-md`}
                style={
                  activeProfile?.avatarHex
                    ? { background: `linear-gradient(135deg, ${activeProfile.avatarHex}, #09090B)` }
                    : undefined
                }
              >
                {activeProfile?.avatarEmoji ?? '🎬'}
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="flex-1 text-left min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {activeProfile?.name ?? 'Perfil'}
                </p>
                <p className="text-[11px] text-zinc-400 flex items-center gap-1">
                  {nuvioSession ? (
                    <>
                      <Cloud className="w-3 h-3 text-emerald-400" /> Nuvio Cloud
                    </>
                  ) : (
                    <>
                      <Users className="w-3 h-3" /> Trocar perfil
                    </>
                  )}
                </p>
              </div>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main
        className={`flex-1 min-w-0 pb-20 md:pb-8 transition-all duration-300 ${
          sidebarCollapsed ? 'md:pl-[76px]' : 'md:pl-[232px]'
        }`}
      >
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0D0D11]/95 backdrop-blur-2xl border-t border-white/[0.08] px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around gap-0.5 overflow-x-auto no-scrollbar">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `min-w-0 flex-1 flex flex-col items-center gap-0.5 px-1 py-1.5 rounded-xl text-[10px] font-medium transition-colors ${
                isActive ? 'text-violet-400' : 'text-zinc-400 hover:text-zinc-200'
              }`
            }
          >
            <Icon className="w-5 h-5 shrink-0" />
            <span className="truncate max-w-full">
              {label === 'Configurações' ? 'Ajustes' : label}
            </span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={switchProfileScreen}
          className="min-w-0 flex-1 flex flex-col items-center gap-0.5 px-1 py-1 rounded-xl text-[10px] font-medium text-zinc-400 hover:text-zinc-200"
        >
          <span className="text-base leading-none">{activeProfile?.avatarEmoji ?? '🎬'}</span>
          <span className="truncate max-w-full">Perfil</span>
        </button>
      </nav>

      <ToastContainer />
    </div>
  );
}
