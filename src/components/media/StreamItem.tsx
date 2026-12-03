import { Play, Copy, ExternalLink, Zap, AlertTriangle, Magnet, CheckCircle2 } from 'lucide-react';
import type { StremioStream } from '../../types/stremio';
import {
  buildExternalPlayerUrls,
  buildMagnetUrl,
  evaluateStreamCompatibility,
  matchesPreferredLanguage,
  parseStreamMetadata,
} from '../../services/streamParser';
import { Badge } from '../ui/Toast';
import { useAppStore } from '../../store/useAppStore';
import { parseRuntimeSeconds, prepareInfuseCallback } from '../../utils/infuseCallback';

export interface StreamMediaContext {
  metaId: string;
  type: string;
  name: string;
  poster?: string;
  background?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  videoId?: string;
  runtime?: string;
}

interface StreamItemProps {
  stream: StremioStream;
  addonName: string;
  torboxCached?: boolean;
  mediaContext?: StreamMediaContext;
  onPlay: (stream: StremioStream) => void;
}

export function StreamItem({ stream, addonName, torboxCached, mediaContext, onPlay }: StreamItemProps) {
  const pushToast = useAppStore((s) => s.pushToast);
  const settings = useAppStore((s) => s.profileData.settings);
  const history = useAppStore((s) => s.profileData.history);
  const failedStreamUrls = useAppStore((s) => s.failedStreamUrls);
  const torrentServerEnabled = settings.torrentServerEnabled;
  const torboxEnabled = Boolean(settings.torboxApiKey?.trim());
  const canResolveTorboxHere = torboxEnabled && settings.corsProxyEnabled;
  const canResolveP2p = Boolean(torrentServerEnabled || canResolveTorboxHere);

  const parsed = parseStreamMetadata(stream);
  const compat = evaluateStreamCompatibility(stream, parsed, canResolveP2p);
  const isPreferredLang = matchesPreferredLanguage(parsed, settings.preferredAudioLanguage);
  const failedReason = stream.url ? failedStreamUrls[stream.url] : undefined;
  const effectiveCompatible = !failedReason && compat.compatible;
  const playableUrl = stream.url ?? stream.externalUrl;
  const magnetUrl = !playableUrl ? buildMagnetUrl(stream) : null;
  const canPlayInBrowser = Boolean(
    stream.url || (stream.infoHash && (torboxEnabled || torrentServerEnabled)),
  );

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const text = playableUrl || magnetUrl || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      pushToast(magnetUrl ? 'Magnet link copiado!' : 'Link do stream copiado!', 'success');
    } catch {
      pushToast('Não foi possível copiar o link.', 'error');
    }
  };

  const savedProgress = mediaContext
    ? history.find((h) => {
        if (h.id !== mediaContext.metaId) return false;
        if (mediaContext.type === 'series') {
          return (
            (mediaContext.season !== undefined &&
              mediaContext.episode !== undefined &&
              h.season === mediaContext.season &&
              h.episode === mediaContext.episode) ||
            (mediaContext.videoId && h.videoId === mediaContext.videoId)
          );
        }
        return true;
      })
    : undefined;
  const infuseResumeSec =
    savedProgress && !savedProgress.completed && savedProgress.currentTime > 5
      ? Math.floor(savedProgress.currentTime)
      : undefined;

  const formatMmSs = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const openExternal = (e: React.MouseEvent, target: 'vlc' | 'infuse') => {
    e.stopPropagation();
    if (!playableUrl) return;

    if (target === 'infuse' && mediaContext) {
      const xSuccessUrl = prepareInfuseCallback({
        profileId: useAppStore.getState().activeProfileId ?? undefined,
        metaId: mediaContext.metaId,
        type: mediaContext.type,
        name: mediaContext.name,
        poster: mediaContext.poster,
        background: mediaContext.background,
        season: mediaContext.season,
        episode: mediaContext.episode,
        episodeTitle: mediaContext.episodeTitle,
        videoId: mediaContext.videoId,
        streamUrl: playableUrl,
        streamName: stream.name || stream.description || stream.title || addonName,
        knownDuration:
          savedProgress?.duration && savedProgress.duration > 0
            ? savedProgress.duration
            : undefined,
        runtimeSeconds: parseRuntimeSeconds(mediaContext.runtime),
      });

      const urls = buildExternalPlayerUrls(playableUrl, {
        positionSeconds: infuseResumeSec,
        filename: stream.behaviorHints?.filename,
        xSuccessUrl,
      });
      window.location.href = urls.infuse;
      return;
    }

    const urls = buildExternalPlayerUrls(playableUrl, {
      filename: stream.behaviorHints?.filename,
    });
    window.location.href = urls[target];
  };

  return (
    <div className="nv-surface rounded-2xl p-4 hover:border-violet-500/40 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <button
        type="button"
        data-nav-item
        onClick={() => onPlay(stream)}
        className="nv-focusable flex-1 text-left flex items-start gap-3.5 min-w-0 rounded-xl"
      >
        <div
          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
            failedReason
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
              : effectiveCompatible && compat.level === 'compatible'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : canPlayInBrowser
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                  : 'bg-zinc-800/70 border-white/10 text-zinc-400'
          }`}
        >
          {canPlayInBrowser ? (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5" />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-white">{parsed.cleanTitle}</span>
            <span className="text-[11px] text-zinc-500">• {addonName}</span>
          </div>

          <p className="text-xs text-zinc-400 whitespace-pre-line break-words line-clamp-2">
            {parsed.cleanDescription}
          </p>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {parsed.fileExtension && (
              <Badge
                variant={
                  parsed.fileExtension === 'MP4' || parsed.fileExtension === 'HLS'
                    ? 'cyan'
                    : parsed.fileExtension === 'MKV' || parsed.fileExtension === 'AVI'
                      ? 'amber'
                      : 'default'
                }
              >
                {parsed.fileExtension}
              </Badge>
            )}
            {failedReason ? (
              <Badge variant="rose">Falhou neste navegador</Badge>
            ) : compat.level === 'compatible' ? (
              <Badge variant="emerald">
                <CheckCircle2 className="w-3 h-3" />
                Compatível
              </Badge>
            ) : (
              compat.reason && (
                <Badge variant={compat.level === 'uncertain' ? 'amber' : 'rose'}>
                  {compat.reason}
                </Badge>
              )
            )}
            {parsed.resolution && (
              <Badge variant={parsed.resolution === '4K' ? 'primary' : 'cyan'}>
                {parsed.resolution}
              </Badge>
            )}
            {parsed.hdr && <Badge variant="amber">{parsed.hdr}</Badge>}
            {parsed.isCached && (
              <Badge variant="emerald">
                <Zap className="w-3 h-3" />
                {parsed.debridService || 'Cached'}
              </Badge>
            )}
            {parsed.isUncachedDebrid && (
              <Badge variant="amber">Não em cache (pode demorar)</Badge>
            )}
            {!parsed.isCached && torboxCached && (
              <Badge variant="emerald">
                <Zap className="w-3 h-3" />
                TB+ Cached
              </Badge>
            )}
            {parsed.codec && <Badge>{parsed.codec}</Badge>}
            {parsed.audio && <Badge>{parsed.audio}</Badge>}
            {parsed.sizeLabel && <Badge>{parsed.sizeLabel}</Badge>}
            {parsed.seeders !== undefined && <Badge>👤 {parsed.seeders}</Badge>}
            {parsed.languages.map((lang) => (
              <Badge key={lang} variant={isPreferredLang ? 'primary' : 'default'}>
                {lang}
              </Badge>
            ))}
            {parsed.isMagnetOrInfoHash && (
              <Badge variant={torboxEnabled || torrentServerEnabled ? 'emerald' : 'rose'}>
                {torboxEnabled
                  ? torboxCached
                    ? 'Pronto via TorBox (HTTPS)'
                    : 'Resolver via TorBox'
                  : torrentServerEnabled
                    ? 'P2P via Servidor Local'
                    : 'Torrent P2P (Magnet / TorBox / Debrid)'}
              </Badge>
            )}
          </div>
        </div>
      </button>

      {playableUrl ? (
        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={(e) => void handleCopy(e)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-zinc-300"
            title="Copiar link do stream"
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Copiar</span>
          </button>
          <button
            type="button"
            onClick={(e) => openExternal(e, 'vlc')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-zinc-300"
            title="Abrir no VLC"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            VLC
          </button>
          <button
            type="button"
            onClick={(e) => openExternal(e, 'infuse')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-zinc-300"
            title={
              infuseResumeSec
                ? `Retomar no Infuse de ${formatMmSs(infuseResumeSec)}`
                : 'Abrir no Infuse'
            }
          >
            {infuseResumeSec ? `Infuse (${formatMmSs(infuseResumeSec)})` : 'Infuse'}
          </button>
        </div>
      ) : magnetUrl ? (
        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={(e) => void handleCopy(e)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-zinc-300"
            title="Copiar Magnet Link"
          >
            <Copy className="w-3.5 h-3.5" />
            Copiar Magnet
          </button>
          <a
            href={magnetUrl}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-600/25 hover:bg-violet-600/40 border border-violet-500/35 text-xs text-violet-200"
            title="Abrir Magnet no app do sistema"
          >
            <Magnet className="w-3.5 h-3.5" />
            Magnet
          </a>
        </div>
      ) : null}
    </div>
  );
}
