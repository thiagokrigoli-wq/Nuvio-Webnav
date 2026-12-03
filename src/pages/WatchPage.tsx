import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { useAddonStreams, useCorsConfig, useMetaDetail } from '../hooks/useStremioQueries';
import { VideoPlayer } from '../components/player/VideoPlayer';
import { PlayerLoadingOverlay } from '../components/player/PlayerLoadingOverlay';
import { StreamItem } from '../components/media/StreamItem';
import { resolveTorboxTorrentStream } from '../services/torboxService';
import {
  evaluateStreamCompatibility,
  parseStreamMetadata,
  scoreStreamPreference,
} from '../services/streamParser';
import { enterImmersivePlayerMode } from '../utils/fullscreen';
import type { StremioStream, StremioSubtitle } from '../types/stremio';
import { useAppStore } from '../store/useAppStore';

function formatResumeClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface WatchLocationState {
  streamUrl?: string;
  streamName?: string;
  streamDescription?: string;
  resumeTime?: number;
  videoId?: string;
  filename?: string;
  videoSize?: number;
  videoHash?: string;
  embeddedSubtitles?: StremioSubtitle[];
  preferredAddonId?: string;
  preferredAddonName?: string;
  streamSourceVerified?: boolean;
  fromContinueWatching?: boolean;
  forceSourceChoice?: boolean;
  fromNextEpisode?: boolean;
}

export function WatchPage() {
  const { type = 'movie', id = '', season, episode } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const pushToast = useAppStore((s) => s.pushToast);
  const history = useAppStore((s) => s.profileData.history);
  const settings = useAppStore((s) => s.profileData.settings);
  const failedStreamUrls = useAppStore((s) => s.failedStreamUrls);
  const torboxApiKey = settings.torboxApiKey;
  const cors = useCorsConfig();

  const navState = (location.state as WatchLocationState | null) ?? {};
  const seasonNum = season ? Number(season) : undefined;
  const episodeNum = episode ? Number(episode) : undefined;

  const { data: meta } = useMetaDetail(type, id);

  const sortedVideos = useMemo(() => {
    if (!meta?.videos) return [];
    return [...meta.videos].sort((a, b) => {
      const sa = a.season ?? 1;
      const sb = b.season ?? 1;
      if (sa !== sb) return sa - sb;
      return (a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0);
    });
  }, [meta?.videos]);

  const currentVideo = useMemo(() => {
    if (type !== 'series' || sortedVideos.length === 0) return undefined;
    return (
      sortedVideos.find(
        (v) =>
          (v.season ?? 1) === (seasonNum ?? 1) &&
          (v.episode ?? v.number ?? 1) === (episodeNum ?? 1),
      ) ?? sortedVideos[0]
    );
  }, [type, sortedVideos, seasonNum, episodeNum]);

  const nextVideo = useMemo(() => {
    if (!currentVideo) return undefined;
    const idx = sortedVideos.findIndex((v) => v.id === currentVideo.id);
    if (idx >= 0 && idx + 1 < sortedVideos.length) {
      return sortedVideos[idx + 1];
    }
    return undefined;
  }, [currentVideo, sortedVideos]);

  const targetVideoId =
    navState.videoId ??
    currentVideo?.id ??
    (type === 'series' && seasonNum !== undefined && episodeNum !== undefined
      ? `${id}:${seasonNum}:${episodeNum}`
      : id);

  // Look up saved progress in history so resuming works from ANY entry point
  const savedHistoryItem = useMemo(() => {
    return history.find((h) => {
      if (h.id !== id) return false;
      if (type === 'series') {
        return (
          (seasonNum !== undefined &&
            episodeNum !== undefined &&
            h.season === seasonNum &&
            h.episode === episodeNum) ||
          (h.videoId && h.videoId === targetVideoId)
        );
      }
      return true;
    });
  }, [history, id, type, seasonNum, episodeNum, targetVideoId]);

  const resolvedInitialTime =
    navState.resumeTime ??
    (savedHistoryItem && !savedHistoryItem.completed ? savedHistoryItem.currentTime : 0) ??
    0;

  const { groups, isLoading: streamsLoading } = useAddonStreams(type, targetVideoId);

  const [overrideStream, setOverrideStream] = useState<{
    url: string;
    name?: string;
    description?: string;
    filename?: string;
    addonId?: string;
    subtitles?: StremioSubtitle[];
  } | null>(null);
  const [addonFilter, setAddonFilter] = useState<string>('all');
  const [onlyCompatible, setOnlyCompatible] = useState(false);

  useEffect(() => {
    setOverrideStream(null);
    setAddonFilter('all');
    setOnlyCompatible(false);
  }, [type, id, seasonNum, episodeNum]);

  const canResolveP2p = Boolean(
    settings.torrentServerEnabled || (torboxApiKey?.trim() && cors.enabled),
  );

  const rawSavedStreamUrl = navState.streamUrl ?? savedHistoryItem?.streamUrl;
  const hasVerifiedSavedUrl = Boolean(
    !navState.forceSourceChoice &&
      (navState.streamSourceVerified ?? savedHistoryItem?.streamSourceVerified),
  );
  const savedStreamUrl =
    hasVerifiedSavedUrl && rawSavedStreamUrl && !failedStreamUrls[rawSavedStreamUrl]
      ? rawSavedStreamUrl
      : undefined;
  const savedStreamName = navState.streamName ?? savedHistoryItem?.streamName;
  const savedFilename = navState.filename ?? savedHistoryItem?.streamFilename;
  const savedStreamDescription =
    navState.streamDescription ?? savedHistoryItem?.streamDescription;
  const preferredAddonId = navState.preferredAddonId ?? savedHistoryItem?.addonId;
  const preferredAddonName = navState.preferredAddonName ?? savedHistoryItem?.addonName;

  const fallbackMatch = useMemo(() => {
    const directCandidates = groups
      .flatMap((g) =>
        g.streams
          .filter((s) => Boolean(s.url) && !failedStreamUrls[s.url!])
          .map((s) => {
            const parsed = parseStreamMetadata(s);
            const compat = evaluateStreamCompatibility(s, parsed, canResolveP2p);
            let rank = compat.score * 10;
            const sFilename = s.behaviorHints?.filename;
            const sDesc = s.description || s.title || '';
            const matchedExact = Boolean(
              (savedFilename && sFilename && sFilename === savedFilename) ||
                (savedStreamDescription && sDesc && sDesc === savedStreamDescription),
            );
            if (matchedExact) {
              rank += 80;
            }
            if (preferredAddonId && g.addon.id === preferredAddonId) {
              rank += 25;
            }
            if (parsed.languages.includes('PT-BR')) {
              rank += 4;
            }
            return { stream: s, compat, rank, matchedExact };
          }),
      )
      .sort((a, b) => b.rank - a.rank);

    if (directCandidates.length === 0) return undefined;
    return directCandidates.find((c) => c.compat.compatible) ?? directCandidates[0];
  }, [
    groups,
    failedStreamUrls,
    canResolveP2p,
    preferredAddonId,
    savedFilename,
    savedStreamDescription,
  ]);

  const fallbackPlayableStream = fallbackMatch?.stream;

  const activeStreamUrl =
    overrideStream?.url ?? savedStreamUrl ?? fallbackPlayableStream?.url ?? '';
  const activeStreamName =
    overrideStream?.name ??
    savedStreamName ??
    fallbackPlayableStream?.name ??
    fallbackPlayableStream?.description;
  const activeStreamDescription =
    overrideStream?.description ??
    savedStreamDescription ??
    fallbackPlayableStream?.description ??
    fallbackPlayableStream?.title;
  const activeFilename =
    overrideStream?.filename ?? savedFilename ?? fallbackPlayableStream?.behaviorHints?.filename;

  const activeAddonOwner = useMemo(() => {
    if (!activeStreamUrl) return undefined;
    return groups.find((g) => g.streams.some((s) => s.url === activeStreamUrl))?.addon;
  }, [activeStreamUrl, groups]);

  const activeAddonId = overrideStream?.addonId ?? activeAddonOwner?.id ?? preferredAddonId;
  const activeAddonName = activeAddonOwner?.manifest.name ?? preferredAddonName;

  const needsSourceChoice = Boolean(
    !overrideStream &&
      (navState.forceSourceChoice ||
        (!savedStreamUrl &&
          !fallbackMatch?.matchedExact &&
          !navState.fromNextEpisode &&
          (navState.fromContinueWatching || resolvedInitialTime > 2))),
  );

  const pickerEntries = useMemo(() => {
    const visibleGroups =
      addonFilter === 'all' ? groups : groups.filter((g) => g.addon.id === addonFilter);

    const list = visibleGroups.flatMap((group) =>
      group.streams.map((stream, sIdx) => {
        const parsed = parseStreamMetadata(stream);
        const compat = evaluateStreamCompatibility(stream, parsed, canResolveP2p);
        const isFailed = Boolean(stream.url && failedStreamUrls[stream.url]);
        const sortScore = isFailed
          ? -1
          : scoreStreamPreference(stream, parsed, canResolveP2p, {
              preferredAudioLanguage: settings.preferredAudioLanguage,
              preferredQuality: settings.preferredQuality,
            });
        return {
          addon: group.addon,
          stream,
          sIdx,
          compatible: !isFailed && compat.compatible,
          sortScore,
        };
      }),
    );
    list.sort((a, b) => b.sortScore - a.sortScore);
    return list;
  }, [
    groups,
    addonFilter,
    canResolveP2p,
    failedStreamUrls,
    settings.preferredAudioLanguage,
    settings.preferredQuality,
  ]);

  const handleSwitchStream = async (stream: StremioStream) => {
    const ownerAddon = groups.find((g) => g.streams.includes(stream));

    if (!stream.url && stream.infoHash && torboxApiKey?.trim()) {
      pushToast('Resolvendo stream via TorBox...', 'info');
      try {
        const resolved = await resolveTorboxTorrentStream(
          torboxApiKey,
          stream,
          seasonNum,
          episodeNum,
          cors,
        );
        void enterImmersivePlayerMode();
        setOverrideStream({
          url: resolved.url,
          name: stream.name || stream.description || stream.title || 'TorBox',
          description: stream.description || stream.title,
          filename: resolved.filename ?? stream.behaviorHints?.filename,
          addonId: ownerAddon?.addon.id,
          subtitles: stream.subtitles,
        });
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Erro ao resolver stream via TorBox.',
          'error',
        );
      }
      return;
    }

    if (!stream.url) {
      pushToast('Este stream não possui URL direta reproduzível.', 'error');
      return;
    }
    void enterImmersivePlayerMode();
    setOverrideStream({
      url: stream.url,
      name: stream.name || stream.description || stream.title,
      description: stream.description || stream.title,
      filename: stream.behaviorHints?.filename,
      addonId: ownerAddon?.addon.id,
      subtitles: stream.subtitles,
    });
  };

  const handleNextEpisode = () => {
    if (!nextVideo) return;
    setOverrideStream(null);
    const nextS = nextVideo.season ?? 1;
    const nextE = nextVideo.episode ?? nextVideo.number ?? 1;
    navigate(`/watch/${encodeURIComponent(type)}/${encodeURIComponent(id)}/${nextS}/${nextE}`, {
      replace: true,
      state: {
        videoId: nextVideo.id,
        preferredAddonId: activeAddonId,
        fromNextEpisode: true,
      },
    });
  };

  const goToNextEpisodeDetails = () => {
    if (!nextVideo) return;
    const nextS = nextVideo.season ?? 1;
    const nextE = nextVideo.episode ?? nextVideo.number ?? 1;
    navigate(`/details/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, {
      state: {
        season: nextS,
        episode: nextE,
        autoFocusStreams: true,
      },
    });
  };

  const goToDetailsWithEpisode = () => {
    navigate(`/details/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, {
      state: {
        season: seasonNum,
        episode: episodeNum,
        autoFocusStreams: true,
      },
    });
  };

  if (needsSourceChoice) {
    const allPickerTotal = groups.reduce((acc, g) => acc + g.streams.length, 0);
    const compatibleCount = pickerEntries.filter((e) => e.compatible).length;
    const displayedEntries = onlyCompatible
      ? pickerEntries.filter((e) => e.compatible)
      : pickerEntries;

    return (
      <div className="min-h-[100dvh] bg-[#09090B] text-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={goToDetailsWithEpisode}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs sm:text-sm text-zinc-200"
            >
              <ArrowLeft className="w-4 h-4" />
              Detalhes
            </button>

            {resolvedInitialTime > 2 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-violet-600/20 border border-violet-500/40 text-violet-200 text-xs font-semibold">
                <Clock className="w-3.5 h-3.5" />
                Retomando de {formatResumeClock(resolvedInitialTime)}
              </span>
            )}
          </div>

          <div className="space-y-1">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
              {meta?.name ?? id}
            </h1>
            <p className="text-sm text-zinc-400">
              {seasonNum !== undefined && episodeNum !== undefined
                ? `T${seasonNum} • E${episodeNum}${currentVideo?.title || currentVideo?.name ? ` — ${currentVideo?.title || currentVideo?.name}` : ''} • `
                : ''}
              Escolha sua fonte para continuar de onde parou
            </p>
          </div>

          {/* Addon Selector Bar */}
          {groups.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setAddonFilter('all')}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    addonFilter === 'all'
                      ? 'bg-violet-600 border-violet-500 text-white shadow-lg shadow-violet-600/20'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  Todos ({allPickerTotal})
                </button>
                {groups.map((g) => {
                  const isActive = addonFilter === g.addon.id;
                  return (
                    <button
                      key={g.addon.id}
                      type="button"
                      onClick={() => setAddonFilter(g.addon.id)}
                      className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                        isActive
                          ? 'bg-violet-600 border-violet-500 text-white shadow-lg shadow-violet-600/20'
                          : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      <span>{g.addon.manifest.name}</span>
                      <span className="opacity-75">({g.streams.length})</span>
                      {g.isLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setOnlyCompatible((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  onlyCompatible
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:text-white'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Apenas compatíveis ({compatibleCount})
              </button>
            </div>
          )}

          {streamsLoading && allPickerTotal === 0 ? (
            <div className="flex items-center justify-center gap-3 py-14 text-sm text-zinc-400">
              <Loader2 className="w-5 h-5 animate-spin text-violet-400" />
              Buscando fontes nos addons ativos...
            </div>
          ) : displayedEntries.length === 0 ? (
            <div className="nv-surface rounded-2xl p-8 text-center space-y-3 text-sm text-zinc-400">
              <p>
                {onlyCompatible
                  ? 'Nenhum stream 100% compatível com o player do navegador nesta aba. Desative "Apenas compatíveis" para abrir via Infuse ou VLC.'
                  : 'Nenhuma fonte encontrada para este episódio.'}
              </p>
              {onlyCompatible && (
                <button
                  type="button"
                  onClick={() => setOnlyCompatible(false)}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                >
                  Mostrar todas as fontes ({pickerEntries.length})
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {displayedEntries.map(({ addon, stream, sIdx }) => (
                <StreamItem
                  key={`${addon.id}-${sIdx}-${stream.url || stream.infoHash || sIdx}`}
                  stream={stream}
                  addonName={addon.manifest.name}
                  mediaContext={{
                    metaId: id,
                    type,
                    name: meta?.name ?? id,
                    poster: meta?.poster,
                    background: meta?.background,
                    season: seasonNum,
                    episode: episodeNum,
                    episodeTitle: currentVideo?.title || currentVideo?.name,
                    videoId: targetVideoId,
                    runtime: meta?.runtime,
                  }}
                  onPlay={(s) => void handleSwitchStream(s)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!activeStreamUrl && streamsLoading) {
    return (
      <div className="relative h-[100dvh] bg-[#09090B]">
        <PlayerLoadingOverlay
          title={meta?.name ?? 'Carregando...'}
          subtitle={
            seasonNum !== undefined && episodeNum !== undefined
              ? `T${seasonNum} • E${episodeNum}${currentVideo?.title || currentVideo?.name ? ` — ${currentVideo?.title || currentVideo?.name}` : ''}`
              : undefined
          }
          backdropUrl={meta?.background || meta?.poster}
          statusText="Buscando fontes nos addons..."
          onBack={goToDetailsWithEpisode}
          onSwitchStream={goToDetailsWithEpisode}
        />
      </div>
    );
  }

  if (!activeStreamUrl) {
    return (
      <div className="h-[100dvh] bg-[#09090B] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-rose-400" />
        <h1 className="text-lg font-bold text-white">Nenhum stream direto encontrado</h1>
        <p className="text-sm text-zinc-400 max-w-md">
          Não há URL reproduzível automática para este título ou episódio nos addons ativos. Escolha uma fonte manualmente nos detalhes.
        </p>
        <button
          type="button"
          onClick={goToDetailsWithEpisode}
          className="px-5 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold"
        >
          Escolher Stream nos Detalhes
        </button>
      </div>
    );
  }

  return (
    <VideoPlayer
      key={`${type}:${id}:${seasonNum ?? ''}:${episodeNum ?? ''}`}
      metaId={id}
      type={type}
      title={meta?.name ?? id}
      poster={meta?.poster}
      background={meta?.background}
      season={seasonNum}
      episode={episodeNum}
      episodeTitle={currentVideo?.title || currentVideo?.name}
      videoId={targetVideoId}
      addonId={activeAddonId}
      addonName={activeAddonName}
      streamUrl={activeStreamUrl}
      streamName={activeStreamName}
      streamDescription={activeStreamDescription}
      streamSourceVerified={Boolean(overrideStream || hasVerifiedSavedUrl)}
      initialTime={resolvedInitialTime}
      allowAutoFallback={Boolean(navState.fromNextEpisode)}
      embeddedSubtitles={
        overrideStream?.subtitles ?? navState.embeddedSubtitles ?? fallbackPlayableStream?.subtitles
      }
      subtitleExtra={{
        filename: activeFilename,
        videoSize: navState.videoSize,
        videoHash: navState.videoHash,
      }}
      streamGroups={groups}
      hasNextEpisode={Boolean(nextVideo)}
      nextEpisodeInfo={
        nextVideo
          ? {
              season: nextVideo.season ?? 1,
              episode: nextVideo.episode ?? nextVideo.number ?? 1,
              title: nextVideo.title || nextVideo.name,
            }
          : undefined
      }
      onNextEpisode={handleNextEpisode}
      onChooseNextEpisodeSource={goToNextEpisodeDetails}
      onSwitchStream={(s) => void handleSwitchStream(s)}
      onBack={goToDetailsWithEpisode}
    />
  );
}
