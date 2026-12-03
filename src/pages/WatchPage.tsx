import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Loader2, AlertCircle } from 'lucide-react';
import { useAddonStreams, useCorsConfig, useMetaDetail } from '../hooks/useStremioQueries';
import { VideoPlayer } from '../components/player/VideoPlayer';
import { resolveTorboxTorrentStream } from '../services/torboxService';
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
}

export function WatchPage() {
  const { type = 'movie', id = '', season, episode } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const pushToast = useAppStore((s) => s.pushToast);
  const torboxApiKey = useAppStore((s) => s.profileData.settings.torboxApiKey);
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

  const { groups, isLoading: streamsLoading } = useAddonStreams(type, targetVideoId);

  const [overrideStream, setOverrideStream] = useState<{
    url: string;
    name?: string;
    subtitles?: StremioSubtitle[];
  } | null>(null);

  const fallbackPlayableStream = useMemo(() => {
    for (const g of groups) {
      const found = g.streams.find((s) => Boolean(s.url));
      if (found) return found;
    }
    return undefined;
  }, [groups]);

  const activeStreamUrl =
    overrideStream?.url ?? navState.streamUrl ?? fallbackPlayableStream?.url ?? '';
  const activeStreamName =
    overrideStream?.name ??
    navState.streamName ??
    fallbackPlayableStream?.name ??
    fallbackPlayableStream?.description;

  const handleSwitchStream = async (stream: StremioStream) => {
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
      },
    });
  };

  if (!activeStreamUrl && streamsLoading) {
    return (
      <div className="h-screen bg-black flex flex-col items-center justify-center gap-3 text-zinc-300">
        <Loader2 className="w-8 h-8 animate-spin text-violet-400" />
        <p className="text-sm">Preparando reprodução...</p>
      </div>
    );
  }

  if (!activeStreamUrl) {
    return (
      <div className="h-screen bg-[#09090B] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-rose-400" />
        <h1 className="text-lg font-bold text-white">Nenhum stream direto encontrado</h1>
        <p className="text-sm text-zinc-400 max-w-md">
          Não há URL reproduzível para este título ou episódio nos addons ativos.
        </p>
        <button
          type="button"
          onClick={() => navigate(`/details/${encodeURIComponent(type)}/${encodeURIComponent(id)}`)}
          className="px-5 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold"
        >
          Voltar aos Detalhes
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
      streamUrl={activeStreamUrl}
      streamName={activeStreamName}
      initialTime={navState.resumeTime ?? 0}
      embeddedSubtitles={overrideStream?.subtitles ?? navState.embeddedSubtitles}
      subtitleExtra={{
        filename: navState.filename,
        videoSize: navState.videoSize,
        videoHash: navState.videoHash,
      }}
      streamGroups={groups}
      hasNextEpisode={Boolean(nextVideo)}
      onNextEpisode={handleNextEpisode}
      onSwitchStream={(s) => void handleSwitchStream(s)}
      onBack={() =>
        navigate(`/details/${encodeURIComponent(type)}/${encodeURIComponent(id)}`)
      }
    />
  );
}
