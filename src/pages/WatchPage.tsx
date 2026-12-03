import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { useAddonStreams, useCorsConfig, useMetaDetail } from '../hooks/useStremioQueries';
import { VideoPlayer } from '../components/player/VideoPlayer';
import { PlayerLoadingOverlay } from '../components/player/PlayerLoadingOverlay';
import { resolveTorboxTorrentStream } from '../services/torboxService';
import { evaluateStreamCompatibility, parseStreamMetadata } from '../services/streamParser';
import type { StremioStream, StremioSubtitle } from '../types/stremio';
import { useAppStore } from '../store/useAppStore';

interface WatchLocationState {
  streamUrl?: string;
  streamName?: string;
  resumeTime?: number;
  videoId?: string;
  filename?: string;
  videoSize?: number;
  videoHash?: string;
  embeddedSubtitles?: StremioSubtitle[];
  preferredAddonId?: string;
  preferredAddonName?: string;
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
    addonId?: string;
    subtitles?: StremioSubtitle[];
  } | null>(null);

  const canResolveP2p = Boolean(
    settings.torrentServerEnabled || (torboxApiKey?.trim() && cors.enabled),
  );

  const savedStreamUrl = navState.streamUrl ?? savedHistoryItem?.streamUrl;
  const savedStreamName = navState.streamName ?? savedHistoryItem?.streamName;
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
            const sLabel = s.name || s.description || s.title || '';
            const matchedByName = Boolean(savedStreamName && sLabel === savedStreamName);
            if (matchedByName) {
              rank += 80;
            }
            if (preferredAddonId && g.addon.id === preferredAddonId) {
              rank += 25;
            }
            if (parsed.languages.includes('PT-BR')) {
              rank += 4;
            }
            return { stream: s, compat, rank, matchedByName };
          }),
      )
      .sort((a, b) => b.rank - a.rank);

    if (directCandidates.length === 0) return undefined;
    return directCandidates.find((c) => c.compat.compatible) ?? directCandidates[0];
  }, [groups, failedStreamUrls, canResolveP2p, preferredAddonId, savedStreamName]);

  const fallbackPlayableStream = fallbackMatch?.stream;

  const activeStreamUrl =
    overrideStream?.url ?? savedStreamUrl ?? fallbackPlayableStream?.url ?? '';
  const activeStreamName =
    overrideStream?.name ??
    savedStreamName ??
    fallbackPlayableStream?.name ??
    fallbackPlayableStream?.description;

  const activeAddonOwner = useMemo(() => {
    if (!activeStreamUrl) return undefined;
    return groups.find((g) => g.streams.some((s) => s.url === activeStreamUrl))?.addon;
  }, [activeStreamUrl, groups]);

  const activeAddonId = overrideStream?.addonId ?? activeAddonOwner?.id ?? preferredAddonId;
  const activeAddonName = activeAddonOwner?.manifest.name ?? preferredAddonName;

  const shouldAutoOpenSwitcher = Boolean(
    !overrideStream && !savedStreamUrl && !fallbackMatch?.matchedByName && groups.length > 0,
  );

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
        setOverrideStream({
          url: resolved.url,
          name: stream.name || stream.description || stream.title || 'TorBox',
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
    setOverrideStream({
      url: stream.url,
      name: stream.name || stream.description || stream.title,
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

  if (!activeStreamUrl && streamsLoading) {
    return (
      <div className="relative h-screen bg-[#09090B]">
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
      <div className="h-screen bg-[#09090B] flex flex-col items-center justify-center p-6 text-center space-y-4">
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
      initialTime={resolvedInitialTime}
      autoOpenStreamSwitcher={shouldAutoOpenSwitcher}
      embeddedSubtitles={overrideStream?.subtitles ?? navState.embeddedSubtitles}
      subtitleExtra={{
        filename: navState.filename,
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
