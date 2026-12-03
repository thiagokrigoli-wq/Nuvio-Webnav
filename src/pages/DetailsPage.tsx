import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Circle,
  Loader2,
  Play,
  RefreshCw,
  Star,
  Tv,
  AlertCircle,
  Magnet,
  Copy,
  Zap,
} from 'lucide-react';
import { useAddonStreams, useCorsConfig, useMetaDetail } from '../hooks/useStremioQueries';
import { useAppStore } from '../store/useAppStore';
import { StreamItem } from '../components/media/StreamItem';
import { Modal } from '../components/ui/Modal';
import {
  buildLocalTorrentStreamUrl,
  buildMagnetUrl,
  evaluateStreamCompatibility,
  parseStreamMetadata,
  scoreStreamPreference,
} from '../services/streamParser';
import { checkTorboxCachedHashes, resolveTorboxTorrentStream } from '../services/torboxService';
import type { StremioStream, StremioVideo } from '../types/stremio';

export function DetailsPage() {
  const { type = 'movie', id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const streamsSectionRef = useRef<HTMLDivElement>(null);

  const library = useAppStore((s) => s.profileData.library);
  const history = useAppStore((s) => s.profileData.history);
  const watchedEpisodes = useAppStore((s) => s.profileData.watchedEpisodes);
  const settings = useAppStore((s) => s.profileData.settings);
  const failedStreamUrls = useAppStore((s) => s.failedStreamUrls);
  const toggleLibraryItem = useAppStore((s) => s.toggleLibraryItem);
  const toggleEpisodeWatched = useAppStore((s) => s.toggleEpisodeWatched);
  const markSeasonWatched = useAppStore((s) => s.markSeasonWatched);
  const pushToast = useAppStore((s) => s.pushToast);

  const cors = useCorsConfig();
  const [p2pStreamModal, setP2pStreamModal] = useState<StremioStream | null>(null);
  const [resolvingTorbox, setResolvingTorbox] = useState(false);
  const [torboxCachedMap, setTorboxCachedMap] = useState<Record<string, boolean>>({});
  const [onlyCompatible, setOnlyCompatible] = useState(false);

  const { data: meta, isLoading: metaLoading, isError: metaError } = useMetaDetail(type, id);

  const seasons = useMemo(() => {
    if (!meta?.videos || meta.videos.length === 0) return [];
    const set = new Set<number>();
    meta.videos.forEach((v) => set.add(v.season ?? 1));
    return Array.from(set).sort((a, b) => a - b);
  }, [meta?.videos]);

  const navState = (location.state as {
    autoFocusStreams?: boolean;
    season?: number;
    episode?: number;
  } | null) ?? {};

  const latestTitleHistory = useMemo(
    () => history.find((h) => h.id === id),
    [history, id],
  );

  const [selectedSeason, setSelectedSeason] = useState<number>(
    navState.season ?? latestTitleHistory?.season ?? 1,
  );
  const [selectedVideo, setSelectedVideo] = useState<StremioVideo | null>(null);
  const [addonFilter, setAddonFilter] = useState<string>('all');
  const didInitEpisodeRef = useRef(false);

  useEffect(() => {
    didInitEpisodeRef.current = false;
    setSelectedVideo(null);
    setSelectedSeason(navState.season ?? latestTitleHistory?.season ?? 1);
    setAddonFilter('all');
    setOnlyCompatible(false);
    setP2pStreamModal(null);
    setTorboxCachedMap({});
    // Intentionally only reset on title navigation change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, id]);

  useEffect(() => {
    if (navState.season !== undefined || navState.episode !== undefined) {
      didInitEpisodeRef.current = false;
    }
  }, [navState.season, navState.episode]);

  useEffect(() => {
    if (seasons.length === 0) return;
    const preferredSeason = navState.season ?? latestTitleHistory?.season;
    if (
      !didInitEpisodeRef.current &&
      preferredSeason !== undefined &&
      seasons.includes(preferredSeason)
    ) {
      setSelectedSeason(preferredSeason);
      return;
    }
    if (!seasons.includes(selectedSeason)) {
      const preferred = seasons.includes(1) ? 1 : seasons[0];
      setSelectedSeason(preferred);
    }
  }, [seasons, selectedSeason, navState.season, latestTitleHistory?.season]);

  const episodesInSeason = useMemo(() => {
    if (!meta?.videos) return [];
    return meta.videos
      .filter((v) => (v.season ?? 1) === selectedSeason)
      .sort((a, b) => (a.episode ?? a.number ?? 0) - (b.episode ?? b.number ?? 0));
  }, [meta?.videos, selectedSeason]);

  useEffect(() => {
    if (type !== 'series' || episodesInSeason.length === 0) return;

    if (!didInitEpisodeRef.current) {
      const preferredEp = navState.episode ?? latestTitleHistory?.episode;
      if (preferredEp !== undefined) {
        const match = episodesInSeason.find(
          (v) => (v.episode ?? v.number) === preferredEp,
        );
        if (match) {
          setSelectedVideo(match);
          didInitEpisodeRef.current = true;
          return;
        }
      }
      setSelectedVideo(episodesInSeason[0]);
      didInitEpisodeRef.current = true;
      return;
    }

    if (!selectedVideo) {
      setSelectedVideo(episodesInSeason[0]);
    }
  }, [type, episodesInSeason, selectedVideo, navState.episode, latestTitleHistory?.episode]);

  const streamTargetId = useMemo(() => {
    if (type === 'series') {
      return selectedVideo?.id ?? `${id}:${selectedSeason}:1`;
    }
    return id;
  }, [type, id, selectedVideo?.id, selectedSeason]);

  const {
    streamAddons,
    groups,
    isLoading: streamsLoading,
    isFetching: streamsFetching,
    refetchAll,
  } = useAddonStreams(type, streamTargetId);

  const torboxInfoHashesKey = useMemo(() => {
    const unique = new Set<string>();
    for (const g of groups) {
      for (const s of g.streams) {
        if (!s.url && s.infoHash) {
          unique.add(s.infoHash.toLowerCase());
        }
      }
    }
    return Array.from(unique).sort().join(',');
  }, [groups]);

  useEffect(() => {
    const torboxKey = settings.torboxApiKey?.trim();
    if (!torboxKey || !torboxInfoHashesKey) {
      setTorboxCachedMap({});
      return;
    }

    const hashes = torboxInfoHashesKey.split(',').filter(Boolean);
    if (hashes.length === 0) return;

    let cancelled = false;
    void checkTorboxCachedHashes(torboxKey, hashes, cors).then((cached) => {
      if (cancelled) return;
      const map: Record<string, boolean> = {};
      for (const h of Object.keys(cached)) {
        map[h.toLowerCase()] = true;
      }
      setTorboxCachedMap(map);
    });

    return () => {
      cancelled = true;
    };
  }, [torboxInfoHashesKey, settings.torboxApiKey, cors.enabled, cors.proxyUrl]);

  useEffect(() => {
    if (
      !metaLoading &&
      (location.state as { autoFocusStreams?: boolean } | null)?.autoFocusStreams
    ) {
      streamsSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [location.state, metaLoading]);

  const isInLibrary = library.some((item) => item.id === id && item.type === type);

  const handleToggleFavorite = async () => {
    if (!meta) return;
    const added = await toggleLibraryItem({
      id: meta.id,
      type: meta.type,
      name: meta.name,
      poster: meta.poster,
      background: meta.background,
      releaseInfo: meta.releaseInfo,
      imdbRating: meta.imdbRating,
      genres: meta.genres,
    });
    pushToast(added ? 'Adicionado à Biblioteca!' : 'Removido da Biblioteca.', 'info');
  };

  const getResumeTimeForCurrentTarget = () => {
    const epSeason = type === 'series' ? (selectedVideo?.season ?? selectedSeason) : undefined;
    const epNum =
      type === 'series' ? (selectedVideo?.episode ?? selectedVideo?.number ?? 1) : undefined;

    const match = history.find((h) => {
      if (h.id !== id) return false;
      if (type === 'series') {
        return (
          (h.season === epSeason && h.episode === epNum) ||
          (h.videoId && h.videoId === streamTargetId)
        );
      }
      return true;
    });

    if (!match || match.completed || match.currentTime <= 2) return 0;
    return match.currentTime;
  };

  const handlePlayStream = async (stream: StremioStream) => {
    const resumeTime = getResumeTimeForCurrentTarget();
    const ownerAddon = groups.find((g) => g.streams.includes(stream));

    if (stream.externalUrl && !stream.url) {
      window.open(stream.externalUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    if (!stream.url && stream.infoHash) {
      const torboxKey = settings.torboxApiKey?.trim();
      if (torboxKey) {
        setResolvingTorbox(true);
        try {
          const epSeason = type === 'series' ? (selectedVideo?.season ?? selectedSeason) : undefined;
          const epNum =
            type === 'series'
              ? (selectedVideo?.episode ?? selectedVideo?.number ?? 1)
              : undefined;
          const resolved = await resolveTorboxTorrentStream(
            torboxKey,
            stream,
            epSeason,
            epNum,
            cors,
          );

          const watchPath =
            type === 'series' && selectedVideo
              ? `/watch/${encodeURIComponent(type)}/${encodeURIComponent(id)}/${epSeason}/${epNum}`
              : `/watch/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;

          const ownerAddon = groups.find((g) => g.streams.includes(stream));
          navigate(watchPath, {
            state: {
              streamUrl: resolved.url,
              streamName: stream.name || stream.description || stream.title || 'TorBox',
              streamDescription: stream.description || stream.title,
              streamSourceVerified: true,
              preferredAddonId: ownerAddon?.addon.id,
              preferredAddonName: ownerAddon?.addon.manifest.name,
              videoId: streamTargetId,
              resumeTime,
              filename: resolved.filename ?? stream.behaviorHints?.filename,
              videoSize: resolved.videoSize ?? stream.behaviorHints?.videoSize,
              videoHash: stream.behaviorHints?.videoHash,
              embeddedSubtitles: stream.subtitles,
            },
          });
          return;
        } catch (err) {
          pushToast(
            err instanceof Error ? err.message : 'Erro ao resolver stream via TorBox.',
            'error',
          );
          return;
        } finally {
          setResolvingTorbox(false);
        }
      }

      if (settings.torrentServerEnabled && settings.torrentServerUrl.trim()) {
        const localHttpUrl = buildLocalTorrentStreamUrl(stream, settings.torrentServerUrl);
        if (localHttpUrl) {
          const watchPath =
            type === 'series' && selectedVideo
              ? `/watch/${encodeURIComponent(type)}/${encodeURIComponent(id)}/${selectedVideo.season ?? selectedSeason}/${selectedVideo.episode ?? selectedVideo.number ?? 1}`
              : `/watch/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;

          navigate(watchPath, {
            state: {
              streamUrl: localHttpUrl,
              streamName: stream.name || stream.description || stream.title || 'Torrent Local',
              preferredAddonId: ownerAddon?.addon.id,
              preferredAddonName: ownerAddon?.addon.manifest.name,
              streamSourceVerified: true,
              videoId: streamTargetId,
              resumeTime,
              filename: stream.behaviorHints?.filename,
              videoSize: stream.behaviorHints?.videoSize,
              videoHash: stream.behaviorHints?.videoHash,
              embeddedSubtitles: stream.subtitles,
            },
          });
          return;
        }
      }

      setP2pStreamModal(stream);
      return;
    }

    if (!stream.url) {
      pushToast('Este stream não possui URL reproduzível.', 'error');
      return;
    }

    if (stream.url.startsWith('magnet:')) {
      window.location.href = stream.url;
      return;
    }

    const watchPath =
      type === 'series' && selectedVideo
        ? `/watch/${encodeURIComponent(type)}/${encodeURIComponent(id)}/${selectedVideo.season ?? selectedSeason}/${selectedVideo.episode ?? selectedVideo.number ?? 1}`
        : `/watch/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;

    navigate(watchPath, {
      state: {
        streamUrl: stream.url,
        streamName: stream.name || stream.description || stream.title || 'Stream',
        streamDescription: stream.description || stream.title,
        streamSourceVerified: true,
        preferredAddonId: ownerAddon?.addon.id,
        preferredAddonName: ownerAddon?.addon.manifest.name,
        videoId: streamTargetId,
        resumeTime,
        filename: stream.behaviorHints?.filename,
        videoSize: stream.behaviorHints?.videoSize,
        videoHash: stream.behaviorHints?.videoHash,
        embeddedSubtitles: stream.subtitles,
      },
    });
  };

  const allStreamsTotal = useMemo(
    () => groups.reduce((acc, g) => acc + g.streams.length, 0),
    [groups],
  );

  const visibleGroups =
    addonFilter === 'all' ? groups : groups.filter((g) => g.addon.id === addonFilter);

  const canResolveP2p = Boolean(
    settings.torrentServerEnabled ||
      (settings.torboxApiKey?.trim() && settings.corsProxyEnabled),
  );

  const sortedEntries = useMemo(() => {
    const entries = visibleGroups.flatMap((group) =>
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

    entries.sort((a, b) => b.sortScore - a.sortScore);
    return entries;
  }, [
    visibleGroups,
    canResolveP2p,
    failedStreamUrls,
    settings.preferredAudioLanguage,
    settings.preferredQuality,
  ]);

  const compatibleCount = sortedEntries.filter((e) => e.compatible).length;
  const displayedEntries = onlyCompatible
    ? sortedEntries.filter((e) => e.compatible)
    : sortedEntries;
  const totalStreams = sortedEntries.length;

  if (metaLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center gap-3 text-zinc-400">
        <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
        <span>Carregando detalhes...</span>
      </div>
    );
  }

  if (metaError || !meta) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-rose-400 mx-auto" />
        <h1 className="text-xl font-bold text-white">Não foi possível carregar este título</h1>
        <p className="text-sm text-zinc-400">
          Verifique se o addon de metadados (Cinemeta) está ativo e acessível.
        </p>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="px-4 py-2 rounded-xl bg-white/10 text-sm text-white"
        >
          Voltar
        </button>
      </div>
    );
  }

  const backdrop = meta.background || meta.poster;

  return (
    <div className="pb-16">
      {/* Immersive Backdrop Header */}
      <div className="relative min-h-[420px] sm:min-h-[480px] flex items-end overflow-hidden">
        {backdrop && (
          <img
            src={backdrop}
            alt={meta.name}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/70 to-black/30" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#09090B] via-[#09090B]/60 to-transparent" />

        <button
          type="button"
          onClick={() => navigate(-1)}
          className="absolute top-5 left-5 sm:left-8 z-20 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl nv-glass text-xs sm:text-sm font-medium text-white hover:bg-white/15"
        >
          <ArrowLeft className="w-4 h-4" /> Voltar
        </button>

        <div className="relative z-10 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-24 pb-8 flex flex-col md:flex-row gap-6 items-start md:items-end">
          {meta.poster && (
            <img
              src={meta.poster}
              alt={meta.name}
              className="hidden md:block w-44 rounded-2xl border border-white/15 shadow-2xl shrink-0"
            />
          )}

          <div className="space-y-3 max-w-3xl">
            {meta.logo ? (
              <img
                src={meta.logo}
                alt={meta.name}
                className="max-h-20 sm:max-h-24 w-auto object-contain object-left"
              />
            ) : (
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
                {meta.name}
              </h1>
            )}

            <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm text-zinc-200">
              {(meta.releaseInfo || meta.year) && <span>{meta.releaseInfo || meta.year}</span>}
              {meta.runtime && <span>• {meta.runtime}</span>}
              {meta.imdbRating && (
                <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                  • <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {meta.imdbRating}
                </span>
              )}
              {meta.genres?.map((g) => (
                <span
                  key={g}
                  className="px-2 py-0.5 rounded-md bg-white/[0.08] border border-white/10 text-[11px]"
                >
                  {g}
                </span>
              ))}
            </div>

            {meta.description && (
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-2xl">
                {meta.description}
              </p>
            )}

            {(meta.director?.length || meta.cast?.length) && (
              <div className="text-xs text-zinc-400 space-y-1 pt-1">
                {meta.director && meta.director.length > 0 && (
                  <p>
                    <strong className="text-zinc-200">Direção:</strong> {meta.director.join(', ')}
                  </p>
                )}
                {meta.cast && meta.cast.length > 0 && (
                  <p>
                    <strong className="text-zinc-200">Elenco:</strong> {meta.cast.slice(0, 6).join(', ')}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {latestTitleHistory && !latestTitleHistory.completed && latestTitleHistory.currentTime > 2 ? (
                <button
                  type="button"
                  onClick={() => {
                    const hasVerified = Boolean(
                      latestTitleHistory.streamSourceVerified && latestTitleHistory.streamUrl,
                    );
                    const watchPath =
                      type === 'series' &&
                      latestTitleHistory.season !== undefined &&
                      latestTitleHistory.episode !== undefined
                        ? `/watch/${encodeURIComponent(type)}/${encodeURIComponent(id)}/${latestTitleHistory.season}/${latestTitleHistory.episode}`
                        : `/watch/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;
                    navigate(watchPath, {
                      state: {
                        streamUrl: hasVerified ? latestTitleHistory.streamUrl : undefined,
                        streamName: latestTitleHistory.streamName,
                        filename: latestTitleHistory.streamFilename,
                        streamDescription: latestTitleHistory.streamDescription,
                        streamSourceVerified: hasVerified,
                        preferredAddonId: latestTitleHistory.addonId,
                        preferredAddonName: latestTitleHistory.addonName,
                        videoId: latestTitleHistory.videoId,
                        resumeTime: latestTitleHistory.currentTime,
                        fromContinueWatching: true,
                      },
                    });
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-black font-bold text-sm hover:bg-zinc-200 transition-colors"
                >
                  <Play className="w-4 h-4 fill-black" />
                  {type === 'series' && latestTitleHistory.season !== undefined
                    ? `Continuar T${latestTitleHistory.season}•E${latestTitleHistory.episode}`
                    : 'Continuar Assistindo'}
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => streamsSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-sm transition-colors ${
                  latestTitleHistory && !latestTitleHistory.completed && latestTitleHistory.currentTime > 2
                    ? 'nv-glass text-white hover:bg-white/15'
                    : 'bg-white text-black hover:bg-zinc-200'
                }`}
              >
                <Play className={`w-4 h-4 ${latestTitleHistory && !latestTitleHistory.completed && latestTitleHistory.currentTime > 2 ? '' : 'fill-black'}`} />
                Ver Streams
              </button>

              <button
                type="button"
                onClick={() => void handleToggleFavorite()}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold transition-colors ${
                  isInLibrary
                    ? 'bg-violet-600/25 border-violet-500/50 text-violet-200'
                    : 'nv-glass text-white hover:bg-white/15'
                }`}
              >
                {isInLibrary ? (
                  <>
                    <BookmarkCheck className="w-4 h-4 text-violet-400" /> Na Biblioteca
                  </>
                ) : (
                  <>
                    <Bookmark className="w-4 h-4" /> Favoritar
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-5 sm:px-8 mt-8 space-y-10">
        {/* Seasons & Episodes (Series) */}
        {type === 'series' && seasons.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {seasons.map((seasonNum) => (
                  <button
                    key={seasonNum}
                    type="button"
                    onClick={() => setSelectedSeason(seasonNum)}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold shrink-0 transition-colors ${
                      selectedSeason === seasonNum
                        ? 'bg-violet-600 text-white'
                        : 'bg-[#121216] border border-white/10 text-zinc-300 hover:text-white'
                    }`}
                  >
                    {seasonNum === 0 ? 'Especiais' : `Temporada ${seasonNum}`}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  void markSeasonWatched(
                    id,
                    episodesInSeason.map((e) => ({
                      id: e.id,
                      season: e.season ?? selectedSeason,
                      episode: e.episode ?? e.number,
                      title: e.title || e.name,
                    })),
                    !episodesInSeason.every((e) => {
                      const epN = e.episode ?? e.number;
                      const se = e.season ?? selectedSeason;
                      return Boolean(
                        watchedEpisodes[`${id}:${e.id}`] ||
                          (epN !== undefined && watchedEpisodes[`${id}:s${se}e${epN}`]),
                      );
                    }),
                  )
                }
                className="text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Alternar temporada assistida
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {episodesInSeason.map((ep) => {
                const epNum = ep.episode ?? ep.number ?? 0;
                const epSeason = ep.season ?? selectedSeason;
                const isSelected = selectedVideo?.id === ep.id;
                const isWatched = Boolean(
                  watchedEpisodes[`${id}:${ep.id}`] ||
                    watchedEpisodes[`${id}:s${epSeason}e${epNum}`],
                );
                const epProgress = history.find(
                  (h) =>
                    h.id === id &&
                    ((h.season === epSeason && h.episode === epNum) || h.videoId === ep.id),
                );

                return (
                  <div
                    key={ep.id}
                    className={`rounded-2xl p-3 border transition-all flex items-center gap-3.5 ${
                      isSelected
                        ? 'bg-violet-600/15 border-violet-500/50'
                        : 'bg-[#121216] border-white/[0.07] hover:border-white/20'
                    }`}
                  >
                    <button
                      type="button"
                      data-nav-item
                      onClick={() => {
                        setSelectedVideo(ep);
                        streamsSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="nv-focusable flex-1 flex items-center gap-3.5 text-left min-w-0 rounded-xl"
                    >
                      <div className="relative w-28 aspect-video rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                        {ep.thumbnail ? (
                          <img
                            src={ep.thumbnail}
                            alt={ep.title || ep.name || `Episódio ${epNum}`}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-600">
                            <Tv className="w-5 h-5" />
                          </div>
                        )}
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-bold text-white">
                          E{epNum}
                        </span>
                        {epProgress && !epProgress.completed && epProgress.progress > 1 && (
                          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
                            <div
                              className="h-full bg-gradient-to-r from-violet-500 to-cyan-400"
                              style={{ width: `${Math.min(100, epProgress.progress)}%` }}
                            />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-semibold text-white truncate">
                          {ep.title || ep.name || `Episódio ${epNum}`}
                        </p>
                        {(ep.overview || ep.description) && (
                          <p className="text-xs text-zinc-400 line-clamp-2">
                            {ep.overview || ep.description}
                          </p>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void toggleEpisodeWatched(id, ep.id, undefined, {
                          type,
                          title: ep.title || ep.name || meta.name,
                          season: epSeason,
                          episode: epNum,
                        })
                      }
                      title={isWatched ? 'Marcar como não assistido' : 'Marcar como assistido'}
                      className="p-2 rounded-xl hover:bg-white/10 transition-colors shrink-0"
                    >
                      {isWatched ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <Circle className="w-5 h-5 text-zinc-500" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Stream Selector */}
        <section ref={streamsSectionRef} className="space-y-4 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                Fontes de Stream{' '}
                {type === 'series' && selectedVideo && (
                  <span className="text-violet-400 text-base font-medium">
                    — T{selectedVideo.season ?? selectedSeason}E
                    {selectedVideo.episode ?? selectedVideo.number ?? 1}
                  </span>
                )}
              </h2>
              <p className="text-xs text-zinc-400">
                {streamAddons.length === 0
                  ? 'Nenhum addon com suporte a streams está instalado/ativo.'
                  : `${totalStreams} stream(s) encontrado(s) em ${streamAddons.length} addon(s).`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyCompatible((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  onlyCompatible
                    ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-200'
                    : 'bg-[#121216] border-white/10 text-zinc-300 hover:text-white'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Apenas compatíveis ({compatibleCount})
              </button>

              <button
                type="button"
                onClick={() => void refetchAll()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs text-zinc-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${streamsFetching ? 'animate-spin' : ''}`} />
                Atualizar
              </button>
            </div>
          </div>

          {/* Dedicated Addon Selector Bar */}
          {streamAddons.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setAddonFilter('all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                  addonFilter === 'all'
                    ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/20'
                    : 'bg-[#121216] border border-white/10 text-zinc-300 hover:text-white'
                }`}
              >
                Todos ({allStreamsTotal})
              </button>
              {groups.map((g) => (
                <button
                  key={g.addon.id}
                  type="button"
                  onClick={() => setAddonFilter(g.addon.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                    addonFilter === g.addon.id
                      ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/20'
                      : 'bg-[#121216] border border-white/10 text-zinc-300 hover:text-white'
                  }`}
                >
                  <span>{g.addon.manifest.name}</span>
                  <span className="opacity-75">({g.streams.length})</span>
                  {g.isLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                </button>
              ))}
            </div>
          )}

          {streamAddons.length === 0 ? (
            <div className="nv-surface rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm text-zinc-300">
                O Cinemeta fornece catálogos e metadados. Para reproduzir filmes e séries, adicione um addon provedor de streams (ex: Torrentio com Debrid, Nuvio Streams, WebStreamr, etc.) na aba <strong>Addons</strong>.
              </p>
              <button
                type="button"
                onClick={() => navigate('/addons')}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
              >
                Gerenciar Addons
              </button>
            </div>
          ) : streamsLoading && totalStreams === 0 ? (
            <div className="flex items-center gap-3 py-10 justify-center text-zinc-400 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-violet-400" />
              Buscando streams nos addons ativos...
            </div>
          ) : displayedEntries.length === 0 ? (
            <div className="nv-surface rounded-2xl p-8 text-center space-y-3 text-sm text-zinc-400">
              <p>
                {onlyCompatible
                  ? 'Nenhum stream 100% compatível com o player do navegador foi encontrado nesta fonte (os disponíveis são MKV/HEVC). Desative "Apenas compatíveis" para abrir via Infuse ou VLC.'
                  : 'Nenhum stream disponível para este título nos addons selecionados.'}
              </p>
              {onlyCompatible && (
                <button
                  type="button"
                  onClick={() => setOnlyCompatible(false)}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                >
                  Mostrar todas as fontes ({totalStreams})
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
                  torboxCached={
                    stream.infoHash
                      ? Boolean(torboxCachedMap[stream.infoHash.toLowerCase()])
                      : false
                  }
                  mediaContext={{
                    metaId: id,
                    type,
                    name: meta.name,
                    poster: meta.poster,
                    background: meta.background,
                    season:
                      selectedVideo?.season ??
                      (type === 'series' ? selectedSeason : undefined),
                    episode: selectedVideo?.episode ?? selectedVideo?.number,
                    episodeTitle: selectedVideo?.title || selectedVideo?.name,
                    videoId: streamTargetId,
                    runtime: meta.runtime,
                  }}
                  onPlay={(s) => void handlePlayStream(s)}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* P2P Torrent Options Modal */}
      <Modal
        open={Boolean(p2pStreamModal)}
        onClose={() => setP2pStreamModal(null)}
        title="Stream Torrent (P2P)"
      >
        {p2pStreamModal && (() => {
          const magnet = buildMagnetUrl(p2pStreamModal);
          return (
            <div className="space-y-4 text-sm text-zinc-300">
              <p className="leading-relaxed">
                Navegadores web puros (como no GitHub Pages) não conseguem baixar torrents P2P diretamente sem um servidor ou serviço intermediário.
              </p>

              <div className="p-3.5 rounded-xl bg-[#09090B] border border-white/10 space-y-2 text-xs text-zinc-400">
                <p className="text-zinc-200 font-semibold">Como assistir a este torrent:</p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    <strong>Via Player Web (sem sair do navegador):</strong> rode o <em>Stremio Service</em> (<code className="text-zinc-200">127.0.0.1:11470</code>) ou <em>TorrServer</em> no seu PC/rede e ative-o nas <strong>Configurações</strong>, ou use um addon configurado com <strong>Debrid</strong> / <strong>HTTP direto</strong>.
                  </li>
                  <li>
                    <strong>Via App Externo:</strong> abra ou copie o Magnet Link abaixo no seu player/cliente torrent (Stremio, WebTorrent, qBittorrent, Soda Player, etc.).
                  </li>
                </ul>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {magnet && (
                  <>
                    <a
                      href={magnet}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
                    >
                      <Magnet className="w-4 h-4" />
                      Abrir Magnet Link
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(magnet);
                        pushToast('Magnet link copiado!', 'success');
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold"
                    >
                      <Copy className="w-4 h-4" />
                      Copiar Magnet
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setP2pStreamModal(null);
                    navigate('/settings');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/35 text-emerald-200 text-xs font-semibold"
                >
                  <Zap className="w-4 h-4 text-emerald-400" />
                  Conectar TorBox / Servidor Local
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {resolvingTorbox && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="nv-glass rounded-2xl px-6 py-5 flex items-center gap-3.5 text-sm text-white shadow-2xl">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-400 shrink-0" />
            <span>Gerando link HTTPS direto no TorBox...</span>
          </div>
        </div>
      )}
    </div>
  );
}
