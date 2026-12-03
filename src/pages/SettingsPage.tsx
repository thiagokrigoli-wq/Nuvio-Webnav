import { useEffect, useRef, useState } from 'react';
import {
  Settings,
  Shield,
  Download,
  Upload,
  Subtitles,
  Play,
  Users,
  Cloud,
  RefreshCw,
  LogOut,
  LogIn,
  Server,
  Zap,
  CheckCircle2,
  Loader2,
  ExternalLink,
  Trash2,
  Copy,
  AlertTriangle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useCorsConfig } from '../hooks/useStremioQueries';
import {
  redeemTorboxDeviceAuth,
  startTorboxDeviceAuth,
  validateTorboxApiKey,
  type TorboxDeviceAuth,
} from '../services/torboxService';
import type {
  AutoSubtitleLanguage,
  NuvioBackupPayload,
  PreferredStreamLanguage,
  PreferredStreamQuality,
} from '../types/app';

export function SettingsPage() {
  const settings = useAppStore((s) => s.profileData.settings);
  const nuvioSession = useAppStore((s) => s.nuvioSession);
  const cloudSyncing = useAppStore((s) => s.cloudSyncing);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateSubtitleSettings = useAppStore((s) => s.updateSubtitleSettings);
  const exportBackup = useAppStore((s) => s.exportBackup);
  const importBackup = useAppStore((s) => s.importBackup);
  const switchProfileScreen = useAppStore((s) => s.switchProfileScreen);
  const syncCurrentProfileFromCloud = useAppStore((s) => s.syncCurrentProfileFromCloud);
  const logoutNuvio = useAppStore((s) => s.logoutNuvio);
  const pushToast = useAppStore((s) => s.pushToast);

  const cors = useCorsConfig();
  const [proxyUrl, setProxyUrl] = useState(settings.corsProxyUrl);
  const [torrentUrl, setTorrentUrl] = useState(settings.torrentServerUrl);
  const [torboxKeyInput, setTorboxKeyInput] = useState(settings.torboxApiKey);
  const [torboxChecking, setTorboxChecking] = useState(false);
  const [torboxEmail, setTorboxEmail] = useState<string | null>(null);
  const [torboxCorsWarning, setTorboxCorsWarning] = useState<string | null>(null);
  const [torboxDeviceAuth, setTorboxDeviceAuth] = useState<TorboxDeviceAuth | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const CLOUDFLARE_WORKER_SNIPPET = `export default {
  async fetch(request, env = {}) {
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\\/$/, '')).filter(Boolean);
    const origin = (request.headers.get('Origin') || '').replace(/\\/$/, '');
    let refOrigin = '';
    try { const r = request.headers.get('Referer'); if (r) refOrigin = new URL(r).origin.replace(/\\/$/, ''); } catch {}
    const caller = origin || refOrigin;
    const okOrigin = allowed.length === 0 || (Boolean(caller) && allowed.includes(caller));
    const reqHdrs = request.headers.get('Access-Control-Request-Headers');
    const cors = {
      'Access-Control-Allow-Origin': allowed.length > 0 ? (okOrigin ? caller : 'null') : '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': reqHdrs || 'Authorization, Content-Type, Range, If-Range, Accept, X-Requested-With, X-Proxy-Token',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
      'Access-Control-Max-Age': '86400',
      ...(allowed.length > 0 ? { Vary: 'Origin' } : {}),
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
    if (!okOrigin) return new Response(JSON.stringify({ ok: false, error: 'Origin not allowed' }), { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } });
    const reqUrl = new URL(request.url);
    const token = String(env.PROXY_TOKEN || '').trim();
    if (token && (request.headers.get('x-proxy-token') || reqUrl.searchParams.get('token') || '') !== token) {
      return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const target = reqUrl.searchParams.get('url');
    if (!target) return new Response(JSON.stringify({ ok: false, error: 'Use ?url=https://...' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
    const headers = new Headers();
    for (const [k, v] of request.headers.entries()) {
      const l = k.toLowerCase();
      if (l === 'host' || l === 'origin' || l === 'referer' || l === 'x-proxy-token' || l.startsWith('cf-') || l.startsWith('x-forwarded-')) continue;
      headers.set(k, v);
    }
    const init = { method: request.method, headers, redirect: 'follow' };
    if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;
    try {
      const up = await fetch(target, init);
      const respHeaders = new Headers(up.headers);
      respHeaders.delete('access-control-allow-credentials');
      respHeaders.delete('set-cookie');
      Object.entries(cors).forEach(([k, v]) => respHeaders.set(k, v));
      return new Response(up.body, { status: up.status, statusText: up.statusText, headers: respHeaders });
    } catch (e) {
      return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
  },
};`;

  const handleCopyWorkerCode = async () => {
    try {
      await navigator.clipboard.writeText(CLOUDFLARE_WORKER_SNIPPET);
      pushToast('Código do Cloudflare Worker copiado!', 'success');
    } catch {
      pushToast('Não foi possível copiar o código.', 'error');
    }
  };

  useEffect(() => {
    setProxyUrl(settings.corsProxyUrl);
  }, [settings.corsProxyUrl]);

  useEffect(() => {
    setTorrentUrl(settings.torrentServerUrl);
  }, [settings.torrentServerUrl]);

  useEffect(() => {
    setTorboxKeyInput(settings.torboxApiKey);
  }, [settings.torboxApiKey]);

  useEffect(() => {
    if (!torboxDeviceAuth) return;
    let cancelled = false;
    let inFlight = false;
    const intervalMs = Math.max(2000, torboxDeviceAuth.intervalSeconds * 1000);
    const timer = window.setInterval(async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const result = await redeemTorboxDeviceAuth(torboxDeviceAuth.deviceCode, cors);
        if (cancelled) return;
        if (result.status === 'authorized') {
          window.clearInterval(timer);
          setTorboxDeviceAuth(null);
          setTorboxKeyInput(result.apiKey);
          await updateSettings({ torboxApiKey: result.apiKey });
          const check = await validateTorboxApiKey(result.apiKey, cors);
          if (!cancelled && check.email) setTorboxEmail(check.email);
          pushToast('TorBox conectado e sincronizado!', 'success');
        }
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (/expir|invalid|404|410|denied|cancel/i.test(msg)) {
          window.clearInterval(timer);
          setTorboxDeviceAuth(null);
          pushToast(msg || 'Código de dispositivo TorBox expirado ou inválido.', 'error');
        }
      } finally {
        inFlight = false;
      }
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [torboxDeviceAuth, cors, updateSettings, pushToast]);

  const handleSaveTorboxKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = torboxKeyInput.trim();
    if (!trimmed) {
      await updateSettings({ torboxApiKey: '' });
      setTorboxEmail(null);
      pushToast('Chave do TorBox removida.', 'info');
      return;
    }

    setTorboxChecking(true);
    setTorboxCorsWarning(null);
    try {
      const check = await validateTorboxApiKey(trimmed, cors);
      if (!check.valid) {
        if (check.networkError) {
          await updateSettings({ torboxApiKey: trimmed });
          setTorboxCorsWarning(
            check.errorMessage ||
              'A API do TorBox (api.torbox.app) bloqueou a conexão direta por CORS.',
          );
          pushToast(
            'Chave salva no perfil, mas api.torbox.app exige CORS Proxy no navegador.',
            'info',
          );
          return;
        }
        pushToast('Chave TorBox inválida ou recusada pela API.', 'error');
        return;
      }
      await updateSettings({ torboxApiKey: trimmed });
      setTorboxEmail(check.email ?? null);
      pushToast(
        nuvioSession
          ? 'TorBox validado e sincronizado com sua conta Nuvio!'
          : 'TorBox validado e salvo neste perfil!',
        'success',
      );
    } finally {
      setTorboxChecking(false);
    }
  };

  const handleStartTorboxDeviceLink = async () => {
    setTorboxChecking(true);
    setTorboxCorsWarning(null);
    try {
      const auth = await startTorboxDeviceAuth(cors);
      setTorboxDeviceAuth(auth);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao iniciar vínculo TorBox.';
      setTorboxCorsWarning(msg);
      pushToast(msg, 'error');
    } finally {
      setTorboxChecking(false);
    }
  };

  const handleSaveProxy = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({ corsProxyUrl: proxyUrl.trim() });
    pushToast('Configuração de CORS Proxy salva!', 'success');
  };

  const handleSaveTorrentServer = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({ torrentServerUrl: torrentUrl.trim() });
    pushToast('Servidor local de torrent salvo!', 'success');
  };

  const handleExport = async () => {
    try {
      const payload = await exportBackup();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nuvio-web-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('Backup JSON exportado com sucesso!', 'success');
    } catch {
      pushToast('Erro ao exportar backup.', 'error');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as NuvioBackupPayload;
      await importBackup(parsed);
      pushToast('Backup restaurado com sucesso!', 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Arquivo de backup inválido.',
        'error',
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white flex items-center gap-3">
            <Settings className="w-7 h-7 text-violet-400" />
            Configurações
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Conta Nuvio Sync, preferências do perfil ativo, proxy CORS e backup local.
          </p>
        </div>

        <button
          type="button"
          onClick={switchProfileScreen}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-200"
        >
          <Users className="w-4 h-4" />
          Trocar Perfil
        </button>
      </div>

      {/* Nuvio Cloud Sync Account */}
      <section className="nv-surface rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Cloud className="w-4 h-4 text-emerald-400" />
              Conta Nuvio Cloud (Nuvio Sync)
            </h2>
            {nuvioSession ? (
              <p className="text-xs text-zinc-300">
                Conectado como <strong className="text-white">{nuvioSession.user.email}</strong> em{' '}
                <code className="text-zinc-400">{nuvioSession.backendUrl}</code>
                {lastSyncedAt && (
                  <span className="text-zinc-500">
                    {' '}
                    • Última sincronização: {new Date(lastSyncedAt).toLocaleTimeString()}
                  </span>
                )}
              </p>
            ) : (
              <p className="text-xs text-zinc-400">
                Não conectado. Entre com sua conta Nuvio para sincronizar perfis, addons, biblioteca e progresso entre dispositivos.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {nuvioSession ? (
              <>
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={() =>
                    void syncCurrentProfileFromCloud().then(() =>
                      pushToast('Sincronizado com Nuvio Cloud!', 'success'),
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
                  Sincronizar Agora
                </button>
                <button
                  type="button"
                  onClick={() => void logoutNuvio()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sair
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={switchProfileScreen}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white"
              >
                <LogIn className="w-3.5 h-3.5" />
                Entrar com Conta Nuvio
              </button>
            )}
          </div>
        </div>
      </section>

      {/* TorBox Integrated Debrid */}
      <section className="nv-surface rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-emerald-400" />
              TorBox (Debrid Integrado ao Perfil)
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Igual ao Nuvio original: salve sua chave do <strong>TorBox</strong> no perfil (sincronizada com a conta Nuvio) para transformar automaticamente streams de torrent (<code className="text-zinc-300">infoHash</code>) de qualquer addon em vídeo HTTPS direto no navegador e no iOS Safari.
            </p>
          </div>

          {settings.torboxApiKey && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-xs font-semibold text-emerald-300 shrink-0 self-start">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {torboxEmail ? `Ativo (${torboxEmail})` : 'TorBox Ativo'}
            </span>
          )}
        </div>

        <form onSubmit={handleSaveTorboxKey} className="flex flex-col sm:flex-row gap-3">
          <input
            type="password"
            value={torboxKeyInput}
            onChange={(e) => setTorboxKeyInput(e.target.value)}
            placeholder="Cole sua API Key do TorBox..."
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 font-mono"
          />
          <button
            type="submit"
            disabled={torboxChecking}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white transition-colors"
          >
            {torboxChecking && <Loader2 className="w-4 h-4 animate-spin" />}
            Validar e Salvar
          </button>
          {settings.torboxApiKey && (
            <button
              type="button"
              onClick={() => {
                setTorboxKeyInput('');
                setTorboxEmail(null);
                void updateSettings({ torboxApiKey: '' });
                pushToast('Chave do TorBox removida.', 'info');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-sm bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300"
              title="Remover TorBox"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </form>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={torboxChecking}
            onClick={() => void handleStartTorboxDeviceLink()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200"
          >
            <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
            Conectar com Código (tor.box/link)
          </button>

          {torboxDeviceAuth && (
            <div className="flex flex-wrap items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
              <span>
                Código: <strong className="font-mono text-sm text-white">{torboxDeviceAuth.userCode}</strong>
              </span>
              <a
                href={torboxDeviceAuth.verificationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-emerald-300 hover:text-white inline-flex items-center gap-1"
              >
                Abrir {torboxDeviceAuth.friendlyVerificationUrl} <ExternalLink className="w-3 h-3" />
              </a>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
            </div>
          )}
        </div>

        {(torboxCorsWarning || (!settings.corsProxyEnabled && settings.torboxApiKey)) && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-100">
                  {torboxCorsWarning ||
                    'A API do TorBox (api.torbox.app) bloqueia requisições diretas do navegador por CORS.'}
                </p>
                <p className="text-amber-200/85 leading-relaxed">
                  Para resolver torrents diretamente pelo TorBox no navegador/iOS, ative um <strong>CORS Proxy URL</strong> abaixo (ex.: Cloudflare Worker gratuito em 1 minuto) — ou use um addon com TorBox integrado no servidor (<strong>Comet</strong>, <strong>MediaFusion</strong> ou <strong>Torrentio</strong>).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyWorkerCode()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-amber-100 font-semibold"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar Código do Cloudflare Worker (Gratuito)
            </button>
          </div>
        )}
      </section>

      {/* CORS Proxy */}
      <section className="nv-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-cyan-400" />
              CORS Proxy URL (Opcional)
            </h2>
            <p className="text-xs text-zinc-400">
              Desativado por padrão. Ative apenas se algum addon específico bloquear requisições diretas do navegador.
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.corsProxyEnabled}
              onChange={(e) => void updateSettings({ corsProxyEnabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-zinc-700 rounded-full peer peer-checked:bg-violet-600 after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
          </label>
        </div>

        <form onSubmit={handleSaveProxy} className="flex flex-col sm:flex-row gap-3">
          <input
            type="url"
            value={proxyUrl}
            onChange={(e) => setProxyUrl(e.target.value)}
            placeholder="https://meu-worker.workers.dev/?url="
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
          />
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-white/[0.08] hover:bg-white/[0.14] text-white transition-colors"
          >
            Salvar URL
          </button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
          <span>
            Dica: use formato <code className="text-zinc-300">https://seu-worker.workers.dev/?url=</code> ou placeholder <code className="text-zinc-300">{'{url}'}</code>.
          </span>
          <button
            type="button"
            onClick={() => void handleCopyWorkerCode()}
            className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 font-medium"
          >
            <Copy className="w-3 h-3" />
            Copiar Worker CORS (Cloudflare)
          </button>
        </div>
      </section>

      {/* Local Torrent Streaming Bridge */}
      <section className="nv-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-emerald-400" />
              Servidor Local de Torrent (Stremio Service / TorrServer)
            </h2>
            <p className="text-xs text-zinc-400">
              Opcional. Se você rodar o <strong>Stremio Service</strong> (<code className="text-zinc-300">http://127.0.0.1:11470</code>) ou <strong>TorrServer</strong> (<code className="text-zinc-300">http://127.0.0.1:8090</code>) no seu PC/rede, o Nuvio Web converte streams de torrent (infoHash) e reproduz direto no player do navegador.
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={settings.torrentServerEnabled}
              onChange={(e) => void updateSettings({ torrentServerEnabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-zinc-700 rounded-full peer peer-checked:bg-emerald-600 after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
          </label>
        </div>

        <form onSubmit={handleSaveTorrentServer} className="flex flex-col sm:flex-row gap-3">
          <input
            type="url"
            value={torrentUrl}
            onChange={(e) => setTorrentUrl(e.target.value)}
            placeholder="http://127.0.0.1:11470"
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
          />
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-white/[0.08] hover:bg-white/[0.14] text-white transition-colors"
          >
            Salvar Servidor
          </button>
        </form>
      </section>

      {/* Player Preferences */}
      <section className="nv-surface rounded-2xl p-5 space-y-5">
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <Play className="w-4 h-4 text-violet-400" />
          Reprodução &amp; Preferências
        </h2>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm text-zinc-200">Autoplay no Próximo Episódio</p>
            <p className="text-xs text-zinc-500">Avança automaticamente quando o episódio termina.</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoPlayNextEpisode}
              onChange={(e) => void updateSettings({ autoPlayNextEpisode: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-zinc-700 rounded-full peer peer-checked:bg-violet-600 after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-white/[0.07]">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Idioma Preferido dos Streams
            </label>
            <select
              value={settings.preferredAudioLanguage ?? 'PT-BR'}
              onChange={(e) =>
                void updateSettings({
                  preferredAudioLanguage: e.target.value as PreferredStreamLanguage,
                })
              }
              className="w-full h-[42px] px-3 rounded-xl bg-[#09090B] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500"
            >
              <option value="PT-BR">PT-BR / Dublado</option>
              <option value="DUAL">Dual Áudio / Multi</option>
              <option value="ENG">Inglês / Original</option>
              <option value="any">Qualquer idioma</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Qualidade Preferida
            </label>
            <select
              value={settings.preferredQuality ?? 'auto'}
              onChange={(e) =>
                void updateSettings({
                  preferredQuality: e.target.value as PreferredStreamQuality,
                })
              }
              className="w-full h-[42px] px-3 rounded-xl bg-[#09090B] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500"
            >
              <option value="auto">Automática (1080p / 4K)</option>
              <option value="4K">4K / 2160p</option>
              <option value="1080p">Full HD 1080p</option>
              <option value="720p">HD 720p (econômica)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Legenda Automática ao Iniciar
            </label>
            <select
              value={settings.autoSubtitleLanguage ?? 'pob'}
              onChange={(e) =>
                void updateSettings({
                  autoSubtitleLanguage: e.target.value as AutoSubtitleLanguage,
                })
              }
              className="w-full h-[42px] px-3 rounded-xl bg-[#09090B] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500"
            >
              <option value="pob">Português (Brasil)</option>
              <option value="por">Português (Portugal)</option>
              <option value="eng">Inglês</option>
              <option value="spa">Espanhol</option>
              <option value="off">Desativada</option>
            </select>
          </div>
        </div>
      </section>

      {/* Default Subtitle Styling */}
      <section className="nv-surface rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <Subtitles className="w-4 h-4 text-amber-400" />
          Aparência Padrão das Legendas
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Tamanho ({settings.subtitleSettings.fontSize}px)
            </label>
            <input
              type="range"
              min={14}
              max={42}
              value={settings.subtitleSettings.fontSize}
              onChange={(e) =>
                void updateSubtitleSettings({ fontSize: Number(e.target.value) })
              }
              className="w-full accent-violet-500"
            />
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Cor do Texto</label>
            <div className="flex items-center gap-2">
              {['#FFFFFF', '#FACC15', '#38BDF8', '#A7F3D0'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => void updateSubtitleSettings({ textColor: c })}
                  style={{ backgroundColor: c }}
                  className={`w-7 h-7 rounded-full border-2 ${
                    settings.subtitleSettings.textColor === c
                      ? 'border-violet-500 scale-110'
                      : 'border-white/20'
                  }`}
                  aria-label={`Cor ${c}`}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Opacidade do Fundo ({Math.round(settings.subtitleSettings.backgroundOpacity * 100)}%)
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.subtitleSettings.backgroundOpacity}
              onChange={(e) =>
                void updateSubtitleSettings({ backgroundOpacity: Number(e.target.value) })
              }
              className="w-full accent-violet-500"
            />
          </div>
        </div>
      </section>

      {/* Export / Import Backup */}
      <section className="nv-surface rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">Backup e Portabilidade (JSON)</h2>
          <p className="text-xs text-zinc-400 mt-1">
            Exporte todos os perfis, addons, favoritos e histórico ("Continuar Assistindo") para transferir entre dispositivos.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-violet-600 hover:bg-violet-500 text-white transition-colors"
          >
            <Download className="w-4 h-4" />
            Exportar Backup (JSON)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-100 transition-colors"
          >
            <Upload className="w-4 h-4" />
            Importar Backup (JSON)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
        </div>
      </section>
    </div>
  );
}
