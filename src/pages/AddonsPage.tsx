import { useState } from 'react';
import {
  Puzzle,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Power,
  Globe,
  RefreshCw,
  Layers,
  SlidersHorizontal,
  ExternalLink,
  Check,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { getAddonConfigureUrl, getResourceNames } from '../services/stremioClient';
import { Badge } from '../components/ui/Toast';
import { CINEMETA_URL } from '../services/storageService';

export function AddonsPage() {
  const addons = useAppStore((s) => s.profileData.addons);
  const installAddon = useAppStore((s) => s.installAddon);
  const toggleAddon = useAppStore((s) => s.toggleAddon);
  const removeAddon = useAppStore((s) => s.removeAddon);
  const moveAddon = useAppStore((s) => s.moveAddon);
  const pushToast = useAppStore((s) => s.pushToast);

  const [urlInput, setUrlInput] = useState('');
  const [installing, setInstalling] = useState(false);
  const [editingAddonId, setEditingAddonId] = useState<string | null>(null);
  const [editUrlInput, setEditUrlInput] = useState('');

  const handleInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setInstalling(true);
    try {
      const installed = await installAddon(urlInput);
      pushToast(`Addon "${installed.manifest.name}" instalado/atualizado!`, 'success');
      setUrlInput('');
    } catch (err) {
      pushToast(
        err instanceof Error
          ? `${err.message} (se for bloqueio de CORS, configure um CORS Proxy nas Configurações)`
          : 'Erro ao instalar addon.',
        'error',
      );
    } finally {
      setInstalling(false);
    }
  };

  const handleReplaceAddonUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUrlInput.trim()) return;
    setInstalling(true);
    try {
      const updated = await installAddon(editUrlInput);
      pushToast(`Addon "${updated.manifest.name}" atualizado com a nova configuração!`, 'success');
      setEditingAddonId(null);
      setEditUrlInput('');
    } catch (err) {
      pushToast(
        err instanceof Error
          ? `${err.message} (se for bloqueio de CORS, configure um CORS Proxy nas Configurações)`
          : 'Erro ao atualizar addon.',
        'error',
      );
    } finally {
      setInstalling(false);
    }
  };

  const handleRestoreCinemeta = async () => {
    setInstalling(true);
    try {
      await installAddon(CINEMETA_URL);
      pushToast('Cinemeta atualizado/restaurado!', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Falha ao restaurar Cinemeta', 'error');
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-3">
            <Puzzle className="w-7 h-7 text-violet-400" />
            Gerenciador de Addons
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Compatível com o protocolo Stremio/Nuvio v3. A ordem define a prioridade nos catálogos e streams.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRestoreCinemeta()}
          disabled={installing}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${installing ? 'animate-spin' : ''}`} />
          Sincronizar Cinemeta
        </button>
      </div>

      {/* Install Addon Form */}
      <form
        onSubmit={handleInstall}
        className="nv-surface rounded-2xl p-5 space-y-3"
      >
        <label className="block text-sm font-medium text-zinc-200">
          Instalar Addon via URL do Manifest
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Globe className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://.../manifest.json ou stremio://.../manifest.json"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#09090B] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
            />
          </div>
          <button
            type="submit"
            disabled={installing || !urlInput.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            {installing ? 'Instalando...' : 'Adicionar Addon'}
          </button>
        </div>
        <p className="text-xs text-zinc-500">
          Links <code className="text-zinc-300">stremio://</code> são convertidos automaticamente para{' '}
          <code className="text-zinc-300">https://</code>.
        </p>
      </form>

      {/* Installed Addons List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs font-medium text-zinc-400 px-1">
          <span>ADDONS INSTALADOS ({addons.length})</span>
          <span>PRIORIDADE (TOP = MAIOR)</span>
        </div>

        {addons.map((addon, idx) => {
          const resources = getResourceNames(addon.manifest.resources);
          const isConfigurable = Boolean(
            addon.manifest.behaviorHints?.configurable ||
              addon.manifest.behaviorHints?.configurationRequired,
          );
          const requiresConfig = Boolean(addon.manifest.behaviorHints?.configurationRequired);
          const configureUrl = getAddonConfigureUrl(addon.transportUrl);
          const isEditingThis = editingAddonId === addon.id;

          return (
            <div
              key={addon.id || addon.transportUrl}
              className={`nv-surface rounded-2xl p-4 sm:p-5 transition-all space-y-3 ${
                addon.enabled ? 'border-white/[0.09]' : 'opacity-60 border-white/[0.04]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-[#09090B] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden">
                    {addon.manifest.logo ? (
                      <img
                        src={addon.manifest.logo}
                        alt={addon.manifest.name}
                        className="w-full h-full object-contain p-1.5"
                      />
                    ) : (
                      <Layers className="w-5 h-5 text-violet-400" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-white text-base">
                        {addon.manifest.name}
                      </h3>
                      <span className="text-xs text-zinc-500">v{addon.manifest.version}</span>
                      {addon.isDefault && <Badge variant="primary">Padrão</Badge>}
                      {requiresConfig && <Badge variant="amber">Requer Configuração</Badge>}
                    </div>

                    {addon.manifest.description && (
                      <p className="text-xs text-zinc-400 line-clamp-2">
                        {addon.manifest.description}
                      </p>
                    )}

                    <p className="text-[11px] text-zinc-500 truncate">{addon.transportUrl}</p>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {resources.map((res) => (
                        <Badge
                          key={res}
                          variant={
                            res === 'stream'
                              ? 'emerald'
                              : res === 'catalog'
                                ? 'cyan'
                                : res === 'subtitles'
                                  ? 'amber'
                                  : 'default'
                          }
                        >
                          {res}
                        </Badge>
                      ))}
                      {addon.manifest.types.map((t) => (
                        <Badge key={t} variant="default">
                          {t}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Controls */}
                <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-center shrink-0">
                  {isConfigurable && (
                    <button
                      type="button"
                      onClick={() => {
                        window.open(configureUrl, '_blank', 'noopener,noreferrer');
                        setEditingAddonId(addon.id);
                        setEditUrlInput('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/35 text-xs font-semibold text-violet-200 transition-colors"
                      title="Abrir página de configuração do addon"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Configurar
                      <ExternalLink className="w-3 h-3 opacity-80" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void moveAddon(addon.id, 'up')}
                    disabled={idx === 0}
                    className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-30 text-zinc-300 transition-colors"
                    title="Mover para cima"
                    aria-label="Mover addon para cima"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void moveAddon(addon.id, 'down')}
                    disabled={idx === addons.length - 1}
                    className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-30 text-zinc-300 transition-colors"
                    title="Mover para baixo"
                    aria-label="Mover addon para baixo"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleAddon(addon.id)}
                    className={`p-2 rounded-xl border transition-colors ${
                      addon.enabled
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-white/[0.04] border-white/10 text-zinc-400 hover:text-white'
                    }`}
                    title={addon.enabled ? 'Desativar addon' : 'Ativar addon'}
                    aria-label={addon.enabled ? 'Desativar addon' : 'Ativar addon'}
                  >
                    <Power className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void removeAddon(addon.id);
                      pushToast(`Addon "${addon.manifest.name}" removido.`, 'info');
                    }}
                    className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 transition-colors"
                    title="Remover addon"
                    aria-label="Remover addon"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {isEditingThis && (
                <form
                  onSubmit={handleReplaceAddonUrl}
                  className="pt-3 border-t border-white/[0.07] space-y-2"
                >
                  <p className="text-xs text-zinc-300">
                    Após configurar na aba aberta (ex.: escolher provedores ou colocar sua chave Debrid/TorBox), copie o link de instalação (<code className="text-zinc-200">stremio://...</code> ou <code className="text-zinc-200">https://.../manifest.json</code>) e cole abaixo para atualizar este addon:
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={editUrlInput}
                      onChange={(e) => setEditUrlInput(e.target.value)}
                      placeholder="Cole a nova URL configurada do manifest.json..."
                      autoFocus
                      className="flex-1 px-3.5 py-2 rounded-xl bg-[#09090B] border border-violet-500/40 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-400"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={installing || !editUrlInput.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Aplicar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAddonId(null);
                          setEditUrlInput('');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-zinc-300 text-xs"
                      >
                        <X className="w-3.5 h-3.5" />
                        Fechar
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
