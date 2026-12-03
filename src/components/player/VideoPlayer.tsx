import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import type Hls from 'hls.js';
import {
  ArrowLeft,
  Copy,
  ExternalLink,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
  Layers,
  AlertTriangle,
  Gauge,
  CheckCircle2,
} from 'lucide-react';
import type { StremioStream, StremioSubtitle } from '../../types/stremio';
import type { InstalledAddon } from '../../types/app';
import { useAppStore } from '../../store/useAppStore';
import { useAddonSubtitles, useCorsConfig } from '../../hooks/useStremioQueries';
import {
  createVttBlobUrl,
  fetchAndParseSubtitle,
  findPreferredSubtitle,
  parseSubtitleText,
  type SubtitleCue,
} from '../../services/subtitleService';
import { applyCorsProxy } from '../../services/stremioClient';
import {
  buildExternalPlayerUrls,
  evaluateStreamCompatibility,
  isHlsStreamUrl,
  parseStreamMetadata,
  scoreStreamPreference,
} from '../../services/streamParser';
import {
  exitImmersivePlayerMode,
  isAppleMobileDevice,
  isMobileViewport,
  lockLandscapeOrientation,
  togglePlayerFullscreen,
} from '../../utils/fullscreen';
import { SubtitleOverlay } from './SubtitleOverlay';
import { SubtitleMenu, type ActiveSubtitleOption } from './SubtitleMenu';
import { StreamSwitcher } from './StreamSwitcher';
import { PlayerLoadingOverlay } from './PlayerLoadingOverlay';
import { prepareInfuseCallback } from '../../utils/infuseCallback';

interface VideoPlayerProps {
  metaId: string;
  type: string;
  title: string;
  poster?: string;
  background?: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  videoId?: string;
  addonId?: string;
  addonName?: string;
  streamUrl: string;
  streamName?: string;
  initialTime?: number;
  autoOpenStreamSwitcher?: boolean;
  allowAutoFallback?: boolean;
  streamDescription?: string;
  streamSourceVerified?: boolean;
  embeddedSubtitles?: StremioSubtitle[];
  subtitleExtra?: { videoHash?: string; videoSize?: number; filename?: string };
  streamGroups: Array<{
    addon: InstalledAddon;
    streams: StremioStream[];
    isLoading: boolean;
  }>;
  hasNextEpisode: boolean;
  nextEpisodeInfo?: { season: number; episode: number; title?: string };
  onNextEpisode?: () => void;
  onChooseNextEpisodeSource?: () => void;
  onSwitchStream: (stream: StremioStream) => void;
  onBack: () => void;
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function VideoPlayer({
  metaId,
  type,
  title,
  poster,
  background,
  season,
  episode,
  episodeTitle,
  videoId,
  addonId,
  addonName,
  streamUrl,
  streamName,
  initialTime = 0,
  autoOpenStreamSwitcher = false,
  allowAutoFallback = false,
  streamDescription,
  streamSourceVerified,
  embeddedSubtitles,
  subtitleExtra,
  streamGroups,
  hasNextEpisode,
  nextEpisodeInfo,
  onNextEpisode,
  onChooseNextEpisodeSource,
  onSwitchStream,
  onBack,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideControlsTimer = useRef<number | null>(null);
  const currentTimeRef = useRef(initialTime);
  const durationRef = useRef(0);
  const hasAppliedInitialSeekRef = useRef(false);
  const hasPlaybackProgressedRef = useRef(false);
  const initialTimeRef = useRef(initialTime);
  if (!hasPlaybackProgressedRef.current) {
    initialTimeRef.current = initialTime;
  } else if (currentTimeRef.current > 2) {
    initialTimeRef.current = currentTimeRef.current;
  }
  const triedUrlsRef = useRef<Set<string>>(new Set());
  const autoFallbackCountRef = useRef(0);
  const hasStartedPlaybackRef = useRef(false);
  const autoMarkedWatchedRef = useRef(false);
  const tryAutoFallbackRef = useRef<(detailText: string) => boolean>(() => false);
  const persistProgressRef = useRef<(forceCompleted?: boolean) => void>(() => {});
  const remoteVttUrlRef = useRef<string | null>(null);
  const localVttUrlsRef = useRef<string[]>([]);
  const subRequestIdRef = useRef(0);
  const manualSubChoiceRef = useRef(false);
  const autoSubTriedRef = useRef<Set<string>>(new Set());

  const upsertWatchHistory = useAppStore((s) => s.upsertWatchHistory);
  const pushToast = useAppStore((s) => s.pushToast);
  const settings = useAppStore((s) => s.profileData.settings);
  const failedStreamUrls = useAppStore((s) => s.failedStreamUrls);
  const markStreamFailed = useAppStore((s) => s.markStreamFailed);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const cors = useCorsConfig();
  const corsRef = useRef(cors);
  corsRef.current = cors;
  const playbackRateRef = useRef(settings.defaultPlaybackRate || 1);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialTime);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(settings.defaultPlaybackRate || 1);
  playbackRateRef.current = playbackRate;
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaErrorDetail, setMediaErrorDetail] = useState<string | null>(null);
  const [useProxyForStream, setUseProxyForStream] = useState(false);
  const [noVideoTrackWarning, setNoVideoTrackWarning] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isBuffering, setIsBuffering] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState('Conectando à fonte...');
  const [hasEnded, setHasEnded] = useState(false);
  const [nextEpCountdown, setNextEpCountdown] = useState<number | null>(null);

  const [showSubMenu, setShowSubMenu] = useState(false);
  const [showStreamSwitcher, setShowStreamSwitcher] = useState(autoOpenStreamSwitcher);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);

  useEffect(() => {
    if (autoOpenStreamSwitcher) {
      setShowStreamSwitcher(true);
    }
  }, [autoOpenStreamSwitcher]);

  // Subtitles state
  const { subtitles: addonSubs, isLoading: loadingSubs } = useAddonSubtitles(
    type,
    videoId || metaId,
    subtitleExtra,
  );

  const mergedAddonSubtitles = [
    ...(embeddedSubtitles ?? []).map((s, idx) => ({
      ...s,
      id: s.id || `embedded-${idx}`,
      addonId: 'stream',
      addonName: 'Stream',
    })),
    ...addonSubs,
  ];

  const [localSubtitles, setLocalSubtitles] = useState<
    Array<ActiveSubtitleOption & { cues: SubtitleCue[]; vttBlobUrl: string }>
  >([]);
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [activeCues, setActiveCues] = useState<SubtitleCue[]>([]);
  const [activeVttUrl, setActiveVttUrl] = useState<string | null>(null);
  const [loadingActiveSub, setLoadingActiveSub] = useState(false);

  const persistProgress = useCallback(
    (forceCompleted?: boolean) => {
      const t = currentTimeRef.current;
      const d = durationRef.current;
      if (!metaId || d <= 0) return;
      // Never wipe an existing saved resume position with 0 before playback/seek has actually started
      if (!forceCompleted && !hasPlaybackProgressedRef.current) return;
      void upsertWatchHistory({
        id: metaId,
        type,
        name: title,
        poster,
        background,
        season,
        episode,
        episodeTitle,
        videoId,
        addonId,
        addonName,
        streamUrl,
        streamName,
        streamFilename: subtitleExtra?.filename,
        streamDescription,
        streamSourceVerified,
        currentTime: forceCompleted ? d : t,
        duration: d,
        ...(forceCompleted ? { completed: true } : {}),
      });
    },
    [
      metaId,
      type,
      title,
      poster,
      background,
      season,
      episode,
      episodeTitle,
      videoId,
      addonId,
      addonName,
      streamUrl,
      streamName,
      subtitleExtra?.filename,
      streamDescription,
      streamSourceVerified,
      upsertWatchHistory,
    ],
  );
  persistProgressRef.current = persistProgress;

  useEffect(() => {
    return () => {
      if (hideControlsTimer.current) {
        window.clearTimeout(hideControlsTimer.current);
      }
      if (remoteVttUrlRef.current) {
        URL.revokeObjectURL(remoteVttUrlRef.current);
        remoteVttUrlRef.current = null;
      }
      for (const blobUrl of localVttUrlsRef.current) {
        URL.revokeObjectURL(blobUrl);
      }
      localVttUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    setUseProxyForStream(false);
    manualSubChoiceRef.current = false;
    autoSubTriedRef.current.clear();
  }, [streamUrl]);

  // Auto-hide controls
  const pokeControls = useCallback(() => {
    setControlsVisible(true);
    if (hideControlsTimer.current) {
      window.clearTimeout(hideControlsTimer.current);
    }
    hideControlsTimer.current = window.setTimeout(() => {
      if (!showSubMenu && !showStreamSwitcher && !showSpeedMenu) {
        setControlsVisible(false);
      }
    }, 3400);
  }, [showSubMenu, showStreamSwitcher, showSpeedMenu]);

  // Attach HLS.js or direct HTML5 stream
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;
    let cancelled = false;

    setMediaError(null);
    setMediaErrorDetail(null);
    setNoVideoTrackWarning(false);
    setIsInitialLoading(true);
    setIsBuffering(false);
    setHasEnded(false);
    setNextEpCountdown(null);
    setLoadingStatus('Conectando à fonte...');
    hasAppliedInitialSeekRef.current = false;
    hasPlaybackProgressedRef.current = false;
    hasStartedPlaybackRef.current = false;
    autoMarkedWatchedRef.current = false;
    triedUrlsRef.current.add(streamUrl);
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const isHls = isHlsStreamUrl(streamUrl);
    const activeCors = corsRef.current;
    const shouldProxy = useProxyForStream && activeCors.enabled && Boolean(activeCors.proxyUrl.trim());
    const effectiveUrl = shouldProxy ? applyCorsProxy(streamUrl, activeCors) : streamUrl;

    const tryApplyInitialSeek = () => {
      const target = initialTimeRef.current;
      if (hasAppliedInitialSeekRef.current || target <= 2) return;
      if (Number.isFinite(video.duration) && target < video.duration - 5) {
        if (Math.abs(video.currentTime - target) < 3) {
          hasAppliedInitialSeekRef.current = true;
          hasPlaybackProgressedRef.current = true;
          return;
        }
        setLoadingStatus(`Retomando de ${formatClock(target)}...`);
        video.currentTime = target;
      }
    };

    const onLoadedMeta = () => {
      setLoadingStatus('Carregando buffer inicial...');
      tryApplyInitialSeek();
      video.playbackRate = playbackRateRef.current;
      void video.play().catch(() => {
        // Autoplay blocked by browser policy until user clicks play
        setIsInitialLoading(false);
      });
    };

    const onLoadedDataEvent = () => {
      tryApplyInitialSeek();
    };

    const onCanPlay = () => {
      tryApplyInitialSeek();
      setIsInitialLoading(false);
      setIsBuffering(false);
    };

    video.addEventListener('loadedmetadata', onLoadedMeta);
    video.addEventListener('loadeddata', onLoadedDataEvent);
    video.addEventListener('canplay', onCanPlay);

    const supportsNativeHls = video.canPlayType('application/vnd.apple.mpegurl') !== '';
    if (isHls && (shouldProxy || !supportsNativeHls)) {
      void (async () => {
        try {
          const { default: Hls } = await import('hls.js');
          if (cancelled) return;
          if (!Hls.isSupported()) {
            video.src = effectiveUrl;
            video.load();
            return;
          }
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: false,
            xhrSetup: shouldProxy
              ? (xhr, reqUrl) => {
                  const proxyOrigin = new URL(effectiveUrl).origin;
                  if (reqUrl.startsWith(proxyOrigin) && !reqUrl.includes('url=')) {
                    const relPath = reqUrl.slice(proxyOrigin.length);
                    const resolvedTarget = new URL(relPath, streamUrl).toString();
                    xhr.open('GET', applyCorsProxy(resolvedTarget, activeCors), true);
                  }
                }
              : undefined,
          });
          hlsRef.current = hls;
          hls.loadSource(effectiveUrl);
          hls.attachMedia(video);
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (data.fatal) {
              const latestCors = corsRef.current;
              if (!useProxyForStream && latestCors.enabled && latestCors.proxyUrl.trim()) {
                setUseProxyForStream(true);
                return;
              }
              const detailText = `HLS ${data.details || 'FATAL_ERROR'}`;
              if (tryAutoFallbackRef.current(detailText)) {
                return;
              }
              setIsInitialLoading(false);
              setIsBuffering(false);
              setMediaErrorDetail(detailText);
              setMediaError(
                'Não foi possível carregar este stream HLS no navegador (bloqueio de CORS ou link expirado).',
              );
            }
          });
        } catch {
          if (!cancelled) {
            video.src = effectiveUrl;
            video.load();
          }
        }
      })();
    } else {
      video.src = effectiveUrl;
      video.load();
    }

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', onLoadedMeta);
      video.removeEventListener('loadeddata', onLoadedDataEvent);
      video.removeEventListener('canplay', onCanPlay);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      persistProgressRef.current();
    };
  }, [streamUrl, useProxyForStream]);

  // Save watch progress every 10 seconds
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (playing) {
        persistProgress();
      }
    }, 10_000);
    return () => window.clearInterval(interval);
  }, [playing, persistProgress]);

  // Keyboard shortcuts inside player
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      if (e.key === ' ' || e.key === 'k') {
        e.preventDefault();
        if (video.paused) void video.play();
        else video.pause();
        pokeControls();
      } else if (e.key === 'ArrowRight' || e.key === 'l') {
        e.preventDefault();
        const maxDur = Number.isFinite(video.duration) ? video.duration : video.currentTime + 10;
        video.currentTime = Math.min(maxDur, video.currentTime + 10);
        pokeControls();
      } else if (e.key === 'ArrowLeft' || e.key === 'j') {
        e.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - 10);
        pokeControls();
      } else if (e.key === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'm') {
        e.preventDefault();
        video.muted = !video.muted;
        setMuted(video.muted);
      } else if (e.key === 'Escape') {
        if (showSubMenu || showStreamSwitcher || showSpeedMenu) {
          setShowSubMenu(false);
          setShowStreamSwitcher(false);
          setShowSpeedMenu(false);
        } else if (!document.fullscreenElement) {
          persistProgress();
          onBack();
        }
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack, persistProgress, pokeControls, showSpeedMenu, showStreamSwitcher, showSubMenu]);

  useEffect(() => {
    const videoEl = videoRef.current as (HTMLVideoElement & { webkitDisplayingFullscreen?: boolean }) | null;
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement || videoEl?.webkitDisplayingFullscreen);
      setIsFullscreen(active);
      if (active) {
        void lockLandscapeOrientation();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    videoEl?.addEventListener('webkitbeginfullscreen', onFsChange);
    videoEl?.addEventListener('webkitendfullscreen', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      videoEl?.removeEventListener('webkitbeginfullscreen', onFsChange);
      videoEl?.removeEventListener('webkitendfullscreen', onFsChange);
    };
  }, []);

  useEffect(() => {
    if (document.fullscreenElement) {
      void lockLandscapeOrientation();
    }
    return () => {
      void exitImmersivePlayerMode();
    };
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play();
    } else {
      video.pause();
    }
    pokeControls();
  };

  const skipBy = (delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    const maxDur = Number.isFinite(video.duration) ? video.duration : video.currentTime + Math.max(0, delta);
    video.currentTime = Math.max(0, Math.min(maxDur, video.currentTime + delta));
    pokeControls();
  };

  const toggleFullscreen = async () => {
    await togglePlayerFullscreen(containerRef.current, videoRef.current);
  };

  const togglePiP = async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      pushToast('Picture-in-Picture não disponível neste vídeo.', 'error');
    }
  };

  const handleSelectSubtitle = useCallback(
    async (option: ActiveSubtitleOption | null, isAuto = false) => {
      if (!isAuto) {
        manualSubChoiceRef.current = true;
      }
      const reqId = ++subRequestIdRef.current;
      const clearRemoteUrl = () => {
        if (remoteVttUrlRef.current) {
          URL.revokeObjectURL(remoteVttUrlRef.current);
          remoteVttUrlRef.current = null;
        }
      };

      if (!option) {
        clearRemoteUrl();
        setSelectedSubId(null);
        setActiveCues([]);
        setActiveVttUrl(null);
        setLoadingActiveSub(false);
        return;
      }

      if (option.isLocal) {
        const local = localSubtitles.find((l) => l.id === option.id);
        if (local) {
          clearRemoteUrl();
          setSelectedSubId(local.id);
          setActiveCues(local.cues);
          setActiveVttUrl(local.vttBlobUrl);
          setLoadingActiveSub(false);
        }
        return;
      }

      if (!option.url) return;
      setSelectedSubId(option.id);
      setLoadingActiveSub(true);
      try {
        const { cues, vttBlobUrl } = await fetchAndParseSubtitle(option.url, corsRef.current);
        if (subRequestIdRef.current !== reqId) {
          URL.revokeObjectURL(vttBlobUrl);
          return;
        }
        clearRemoteUrl();
        remoteVttUrlRef.current = vttBlobUrl;
        setActiveCues(cues);
        setActiveVttUrl(vttBlobUrl);
        pushToast(
          isAuto
            ? `Legenda automática ativada (${option.lang.toUpperCase()} • ${cues.length} falas).`
            : `Legenda carregada (${cues.length} falas).`,
          'success',
        );
      } catch (err) {
        if (subRequestIdRef.current !== reqId) return;
        if (!isAuto) {
          pushToast(
            err instanceof Error ? err.message : 'Erro ao carregar legenda.',
            'error',
          );
        }
        clearRemoteUrl();
        setSelectedSubId(null);
        setActiveCues([]);
        setActiveVttUrl(null);
      } finally {
        if (subRequestIdRef.current === reqId) {
          setLoadingActiveSub(false);
        }
      }
    },
    [localSubtitles, pushToast],
  );

  const autoSubLang = settings.autoSubtitleLanguage ?? 'pob';
  const mergedSubsKey = mergedAddonSubtitles.map((s) => `${s.addonId}:${s.id}`).join('|');

  useEffect(() => {
    if (
      manualSubChoiceRef.current ||
      selectedSubId !== null ||
      loadingActiveSub ||
      autoSubLang === 'off' ||
      mergedAddonSubtitles.length === 0
    ) {
      return;
    }
    const candidate = findPreferredSubtitle(mergedAddonSubtitles, autoSubLang);
    if (!candidate || !candidate.url) return;

    const optionId = `${candidate.addonId}:${candidate.id}`;
    if (autoSubTriedRef.current.has(optionId)) return;
    autoSubTriedRef.current.add(optionId);

    void handleSelectSubtitle(
      {
        id: optionId,
        label: candidate.label || `${candidate.lang.toUpperCase()} — ${candidate.addonName}`,
        lang: candidate.lang,
        url: candidate.url,
      },
      true,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergedSubsKey, autoSubLang, selectedSubId, loadingActiveSub, handleSelectSubtitle]);

  const handleUploadLocalSubtitle = async (file: File) => {
    manualSubChoiceRef.current = true;
    try {
      const text = await file.text();
      const { cues, vttContent } = parseSubtitleText(text);
      const vttBlobUrl = createVttBlobUrl(vttContent);
      localVttUrlsRef.current.push(vttBlobUrl);
      const id = `local-${Date.now()}`;
      const newSub = {
        id,
        label: file.name,
        lang: 'local',
        isLocal: true,
        cues,
        vttBlobUrl,
      };
      setLocalSubtitles((prev) => [newSub, ...prev]);
      setSelectedSubId(id);
      setActiveCues(cues);
      setActiveVttUrl(vttBlobUrl);
      pushToast(`Legenda local "${file.name}" carregada!`, 'success');
    } catch {
      pushToast('Falha ao ler arquivo de legenda.', 'error');
    }
  };

  const handleCopyStream = async () => {
    try {
      await navigator.clipboard.writeText(streamUrl);
      pushToast('Link do stream copiado!', 'success');
    } catch {
      pushToast('Não foi possível copiar o link.', 'error');
    }
  };

  const findNextCompatibleCandidate = useCallback((): StremioStream | null => {
    const canResolveP2p = Boolean(
      settings.torrentServerEnabled ||
        (settings.torboxApiKey?.trim() && settings.corsProxyEnabled),
    );
    const candidates = streamGroups
      .flatMap((g) => g.streams)
      .filter(
        (s) =>
          Boolean(s.url) &&
          s.url !== streamUrl &&
          !triedUrlsRef.current.has(s.url!) &&
          !failedStreamUrls[s.url!],
      )
      .map((s) => {
        const parsed = parseStreamMetadata(s);
        const compat = evaluateStreamCompatibility(s, parsed, canResolveP2p);
        const sortScore = scoreStreamPreference(s, parsed, canResolveP2p, {
          preferredAudioLanguage: settings.preferredAudioLanguage,
          preferredQuality: settings.preferredQuality,
        });
        return { stream: s, compat, sortScore };
      })
      .filter((item) => item.compat.compatible)
      .sort((a, b) => b.sortScore - a.sortScore);

    return candidates[0]?.stream ?? null;
  }, [streamGroups, streamUrl, failedStreamUrls, settings]);

  const tryAutoFallback = useCallback(
    (detailText: string): boolean => {
      markStreamFailed(streamUrl, detailText);
      if (!allowAutoFallback || hasStartedPlaybackRef.current || autoFallbackCountRef.current >= 3) {
        return false;
      }
      const nextCandidate = findNextCompatibleCandidate();
      if (!nextCandidate) return false;

      autoFallbackCountRef.current += 1;
      setIsBuffering(false);
      setIsInitialLoading(true);
      setLoadingStatus(
        `Fonte falhou — tentando próxima opção (${autoFallbackCountRef.current}/3)...`,
      );
      pushToast(
        `Fonte indisponível/incompatível — testando próxima opção (${autoFallbackCountRef.current}/3)...`,
        'info',
      );
      onSwitchStream(nextCandidate);
      return true;
    },
    [allowAutoFallback, streamUrl, markStreamFailed, findNextCompatibleCandidate, pushToast, onSwitchStream],
  );
  tryAutoFallbackRef.current = tryAutoFallback;

  const nextCandidate = mediaError ? findNextCompatibleCandidate() : null;

  const openExternal = (target: 'vlc' | 'infuse') => {
    if (target === 'infuse') {
      const resumeSeconds =
        currentTimeRef.current > 5 ? currentTimeRef.current : initialTimeRef.current;
      const xSuccessUrl = prepareInfuseCallback({
        profileId: useAppStore.getState().activeProfileId ?? undefined,
        metaId,
        type,
        name: title,
        poster,
        background,
        season,
        episode,
        episodeTitle,
        videoId,
        streamUrl,
        streamName,
        knownDuration: durationRef.current > 0 ? durationRef.current : undefined,
      });
      const urls = buildExternalPlayerUrls(streamUrl, {
        positionSeconds: resumeSeconds,
        filename: subtitleExtra?.filename,
        xSuccessUrl,
      });
      window.location.href = urls.infuse;
      return;
    }

    const urls = buildExternalPlayerUrls(streamUrl, {
      filename: subtitleExtra?.filename,
    });
    window.location.href = urls[target];
  };

  const goToNextEpisodeNow = useCallback(() => {
    if (!onNextEpisode) return;
    setNextEpCountdown(null);
    const d = durationRef.current;
    const t = currentTimeRef.current;
    const shouldComplete = d > 30 && t / d >= 0.8;
    persistProgress(shouldComplete);
    onNextEpisode();
  }, [onNextEpisode, persistProgress]);

  useEffect(() => {
    if (nextEpCountdown === null) return;
    if (nextEpCountdown <= 0) {
      goToNextEpisodeNow();
      return;
    }
    const timer = window.setTimeout(() => {
      setNextEpCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [nextEpCountdown, goToNextEpisodeNow]);

  const showNextEpisodeOverlay =
    hasNextEpisode &&
    Boolean(onNextEpisode) &&
    !hasEnded &&
    duration > 60 &&
    duration - currentTime <= 45 &&
    duration - currentTime > 0;

  return (
    <div
      ref={containerRef}
      onMouseMove={pokeControls}
      onClick={() => {
        setShowSubMenu(false);
        setShowStreamSwitcher(false);
        setShowSpeedMenu(false);
        pokeControls();
      }}
      className="relative w-full h-[100dvh] bg-black select-none overflow-hidden flex items-center justify-center"
    >
      <video
        ref={videoRef}
        playsInline
        autoPlay
        preload="auto"
        onClick={(e) => {
          e.stopPropagation();
          if (isMobileViewport()) {
            if (controlsVisible) {
              setControlsVisible(false);
            } else {
              pokeControls();
            }
            return;
          }
          togglePlay();
        }}
        onPlay={() => {
          setPlaying(true);
          const v = videoRef.current;
          if (
            v &&
            initialTimeRef.current > 2 &&
            !hasAppliedInitialSeekRef.current &&
            Number.isFinite(v.duration) &&
            initialTimeRef.current < v.duration - 5
          ) {
            v.currentTime = initialTimeRef.current;
          }
        }}
        onPlaying={() => {
          setPlaying(true);
          setHasEnded(false);
          setNextEpCountdown(null);
          setIsInitialLoading(false);
          setIsBuffering(false);
          hasStartedPlaybackRef.current = true;
          autoFallbackCountRef.current = 0;
          if (initialTimeRef.current <= 2 || hasAppliedInitialSeekRef.current) {
            hasPlaybackProgressedRef.current = true;
          }
        }}
        onWaiting={() => {
          setIsBuffering(true);
        }}
        onSeeking={() => {
          setIsBuffering(true);
        }}
        onSeeked={() => {
          setIsBuffering(false);
          const v = videoRef.current;
          if (
            v &&
            initialTimeRef.current > 2 &&
            Math.abs(v.currentTime - initialTimeRef.current) < 4
          ) {
            hasAppliedInitialSeekRef.current = true;
            hasPlaybackProgressedRef.current = true;
          }
        }}
        onLoadedData={() => {
          setIsInitialLoading(false);
        }}
        onPause={() => {
          setPlaying(false);
          setIsBuffering(false);
          persistProgress();
        }}
        onTimeUpdate={() => {
          const v = videoRef.current;
          if (!v) return;
          if (initialTimeRef.current > 2 && !hasAppliedInitialSeekRef.current) {
            if (Math.abs(v.currentTime - initialTimeRef.current) < 4) {
              hasAppliedInitialSeekRef.current = true;
              hasPlaybackProgressedRef.current = true;
            } else if (
              v.readyState >= 1 &&
              Number.isFinite(v.duration) &&
              initialTimeRef.current < v.duration - 5
            ) {
              v.currentTime = initialTimeRef.current;
              return;
            }
          }
          currentTimeRef.current = v.currentTime;
          setCurrentTime(v.currentTime);
          if (v.currentTime > 1 && (initialTimeRef.current <= 2 || hasAppliedInitialSeekRef.current)) {
            hasPlaybackProgressedRef.current = true;
          }
          if (v.buffered.length > 0) {
            setBufferedEnd(v.buffered.end(v.buffered.length - 1));
          }
          if (v.readyState >= 2 && isInitialLoading) {
            setIsInitialLoading(false);
          }
          if (isBuffering && v.readyState >= 3) {
            setIsBuffering(false);
          }
          if (v.readyState >= 2 && v.currentTime > 1.2 && v.videoWidth === 0) {
            setNoVideoTrackWarning(true);
          } else if (v.videoWidth > 0 && noVideoTrackWarning) {
            setNoVideoTrackWarning(false);
          }
          if (
            Number.isFinite(v.duration) &&
            v.duration > 30 &&
            v.currentTime / v.duration >= 0.85 &&
            !autoMarkedWatchedRef.current
          ) {
            autoMarkedWatchedRef.current = true;
            persistProgress(true);
          }
        }}
        onDurationChange={() => {
          const v = videoRef.current;
          if (!v) return;
          durationRef.current = v.duration;
          setDuration(v.duration);
        }}
        onEnded={() => {
          setPlaying(false);
          setIsBuffering(false);
          setHasEnded(true);
          autoMarkedWatchedRef.current = true;
          persistProgress(true);
          if (hasNextEpisode && onNextEpisode && settings.autoPlayNextEpisode) {
            setNextEpCountdown(4);
          }
        }}
        onError={() => {
          const err = videoRef.current?.error;
          const errCode = err?.code;
          const rawMsg = err?.message?.trim() ?? '';
          const detailText = errCode
            ? `Código ${errCode}${rawMsg ? ` • ${rawMsg}` : ''}`
            : 'Falha ao carregar stream';

          if (tryAutoFallback(detailText)) {
            return;
          }

          setIsInitialLoading(false);
          setIsBuffering(false);
          const isMixedContent =
            window.location.protocol === 'https:' && streamUrl.startsWith('http://');

          if (errCode) {
            setMediaErrorDetail(detailText);
          }

          const looksLikeHttpOrOpenFailure =
            /COULD_NOT_OPEN|HTTP|403|404|502|503|NOT_OPEN|NETWORK|EMPTY_SRC/i.test(rawMsg);

          if (isMixedContent) {
            setMediaError(
              'O navegador bloqueou este stream HTTP dentro de uma página HTTPS (Mixed Content). Ative um CORS Proxy HTTPS nas Configurações ou use um player externo.',
            );
          } else if (looksLikeHttpOrOpenFailure) {
            setMediaError(
              'Não foi possível abrir o link deste stream (o servidor pode estar offline, bloqueando o navegador ou o link expirou). Tente outra fonte ou abra no VLC.',
            );
          } else if (errCode === 3 || errCode === 4) {
            setMediaError(
              'O navegador não conseguiu reproduzir este arquivo (pode ser codec/formato incompatível — como HEVC, Dolby Vision, AC3/DTS ou MKV — ou link recusado pelo servidor). Tente outro stream ou abra em um player externo.',
            );
          } else {
            setMediaError(
              'Erro de rede ao carregar o stream no navegador. Verifique a URL, tente outra fonte ou use um player externo abaixo.',
            );
          }
        }}
        className="w-full h-full object-contain"
      >
        {activeVttUrl && (
          <track
            kind="subtitles"
            src={activeVttUrl}
            label="Legenda"
            default={false}
          />
        )}
      </video>

      {/* Custom Synchronized Subtitle Overlay */}
      <SubtitleOverlay
        cues={activeCues}
        currentTime={currentTime}
        settings={settings.subtitleSettings}
        controlsVisible={controlsVisible}
      />

      {/* Cinematic Nuvio Initial Loading Overlay */}
      <AnimatePresence>
        {!mediaError && isInitialLoading && (
          <PlayerLoadingOverlay
            title={title}
            subtitle={
              season !== undefined && episode !== undefined
                ? `T${season} • E${episode}${episodeTitle ? ` — ${episodeTitle}` : ''}`
                : streamName
            }
            backdropUrl={background || poster}
            statusText={loadingStatus}
            iosMkvWarning={
              isAppleMobileDevice() &&
              /\.mkv(\?|$|\s)/i.test(
                `${subtitleExtra?.filename ?? ''} ${streamName ?? ''} ${streamUrl}`,
              )
            }
            onBack={() => {
              persistProgress();
              onBack();
            }}
            onManualPlay={() => {
              const v = videoRef.current;
              setIsInitialLoading(false);
              if (v) {
                void v.play().catch(() => {});
              }
            }}
            onSwitchStream={() => setShowStreamSwitcher(true)}
            onOpenVlc={() => openExternal('vlc')}
            onOpenInfuse={() => openExternal('infuse')}
          />
        )}
      </AnimatePresence>

      {/* Mid-playback Buffering Spinner Pill */}
      {!mediaError && !isInitialLoading && isBuffering && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="nv-glass px-4 py-3 rounded-2xl flex items-center gap-3 shadow-2xl">
            <div className="w-5 h-5 rounded-full border-2 border-white/15 border-t-violet-400 border-r-cyan-400 animate-spin" />
            <span className="text-xs font-medium text-zinc-100">Carregando buffer...</span>
          </div>
        </div>
      )}

      {/* Video Codec Unsupported Warning (Audio working, Video black) */}
      {!mediaError && noVideoTrackWarning && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-30 flex items-center justify-center p-6 pointer-events-none"
        >
          <div className="pointer-events-auto max-w-lg w-full nv-glass rounded-2xl p-6 space-y-4 text-center shadow-2xl border border-amber-500/30">
            <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
            <h2 className="font-display text-lg font-bold text-white">
              Sem imagem — apenas áudio decodificado
            </h2>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              Este stream está tocando o áudio, mas o navegador não conseguiu decodificar a faixa de vídeo (muito comum em arquivos <strong>HEVC / x265</strong>, <strong>Dolby Vision</strong> ou certos <strong>MKV</strong>). Escolha uma fonte <strong>H.264 / x264</strong> ou abra no VLC.
            </p>
            {(() => {
              const v = videoRef.current;
              if (!v) return null;
              const checks = [
                { label: 'H.264', ok: v.canPlayType('video/mp4; codecs="avc1.42E01E"') !== '' },
                { label: 'HEVC', ok: v.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"') !== '' },
                { label: 'VP9', ok: v.canPlayType('video/webm; codecs="vp9"') !== '' },
                { label: 'AV1', ok: v.canPlayType('video/mp4; codecs="av01.0.04M.08"') !== '' },
              ];
              return (
                <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
                  {checks.map((c) => (
                    <span
                      key={c.label}
                      className={`px-2 py-0.5 rounded-md border ${
                        c.ok
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                          : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      {c.label}: {c.ok ? 'OK' : 'Não suportado'}
                    </span>
                  ))}
                </div>
              );
            })()}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowStreamSwitcher(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs sm:text-sm font-semibold"
              >
                <Layers className="w-4 h-4" /> Trocar Stream
              </button>
              <button
                type="button"
                onClick={() => openExternal('vlc')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs sm:text-sm font-bold"
              >
                <ExternalLink className="w-4 h-4" /> Abrir no VLC
              </button>
              <button
                type="button"
                onClick={() => void handleCopyStream()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white text-xs sm:text-sm font-medium"
              >
                <Copy className="w-4 h-4" /> Copiar Link
              </button>
            </div>
            <button
              type="button"
              onClick={() => setNoVideoTrackWarning(false)}
              className="text-xs text-zinc-400 hover:text-zinc-200"
            >
              Ocultar aviso
            </button>
          </div>
        </div>
      )}

      {/* Media Error / Codec Fallback Overlay */}
      {mediaError && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-30 bg-black/85 backdrop-blur-md flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full nv-surface rounded-2xl p-6 space-y-4 text-center">
            <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
            <h2 className="font-display text-lg font-bold text-white">
              Reprodução direta indisponível
            </h2>
            <p className="text-sm text-zinc-300 leading-relaxed">{mediaError}</p>
            {mediaErrorDetail && (
              <p className="text-[11px] font-mono text-zinc-400 bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 break-all">
                {mediaErrorDetail}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              {nextCandidate && (
                <button
                  type="button"
                  onClick={() => {
                    autoFallbackCountRef.current = 0;
                    onSwitchStream(nextCandidate);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-sm font-bold"
                >
                  <SkipForward className="w-4 h-4 fill-black" /> Testar Próxima Fonte
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowStreamSwitcher(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold"
              >
                <Layers className="w-4 h-4" /> Trocar Stream
              </button>
              {cors.enabled && cors.proxyUrl.trim() && !useProxyForStream && (
                <button
                  type="button"
                  onClick={() => setUseProxyForStream(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black text-sm font-bold"
                >
                  Tentar via CORS Proxy
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCopyStream()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-sm font-medium text-white"
              >
                <Copy className="w-4 h-4" /> Copiar Link
              </button>
              <button
                type="button"
                onClick={() => openExternal('vlc')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-sm font-bold"
              >
                <ExternalLink className="w-4 h-4" /> Abrir no VLC
              </button>
              <button
                type="button"
                onClick={() => openExternal('infuse')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white text-sm font-medium"
              >
                <ExternalLink className="w-4 h-4" /> Infuse
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                persistProgress();
                onBack();
              }}
              className="text-xs text-zinc-400 hover:text-white pt-1"
            >
              Voltar para os detalhes
            </button>
          </div>
        </div>
      )}

      {/* End of Episode / Movie Overlay */}
      {hasEnded && !mediaError && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-30 bg-black/85 backdrop-blur-md flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full nv-surface rounded-2xl p-6 space-y-4 text-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold mx-auto">
              <CheckCircle2 className="w-4 h-4" />
              Marcado como assistido
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-white">
                {type === 'series' ? 'Episódio concluído' : 'Reprodução concluída'}
              </h2>
              {hasNextEpisode && nextEpisodeInfo && (
                <p className="text-sm text-zinc-300">
                  Próximo: <strong className="text-white">T{nextEpisodeInfo.season} • E{nextEpisodeInfo.episode}</strong>
                  {nextEpisodeInfo.title ? ` — ${nextEpisodeInfo.title}` : ''}
                </p>
              )}
              {nextEpCountdown !== null && hasNextEpisode && (
                <p className="text-xs text-violet-300 pt-1">
                  Iniciando automaticamente em {nextEpCountdown}s...
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {hasNextEpisode && onNextEpisode && (
                <button
                  type="button"
                  onClick={goToNextEpisodeNow}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-black text-sm font-bold"
                >
                  <SkipForward className="w-4 h-4 fill-black" />
                  {nextEpCountdown !== null ? 'Assistir Agora' : 'Próximo Episódio'}
                </button>
              )}
              {hasNextEpisode && onChooseNextEpisodeSource && (
                <button
                  type="button"
                  onClick={() => {
                    setNextEpCountdown(null);
                    persistProgress(true);
                    onChooseNextEpisodeSource();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold"
                >
                  <Layers className="w-4 h-4" /> Escolher Fonte
                </button>
              )}
              {nextEpCountdown !== null ? (
                <button
                  type="button"
                  onClick={() => setNextEpCountdown(null)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white text-sm font-medium"
                >
                  Cancelar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setHasEnded(false);
                    if (videoRef.current) {
                      videoRef.current.currentTime = 0;
                      void videoRef.current.play().catch(() => {});
                    }
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-white text-sm font-medium"
                >
                  <RotateCcw className="w-4 h-4" /> Reassistir
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setNextEpCountdown(null);
                persistProgress(true);
                onBack();
              }}
              className="text-xs text-zinc-400 hover:text-white pt-1"
            >
              Voltar para os detalhes
            </button>
          </div>
        </div>
      )}

      {/* Next Episode Button (Last 45s) */}
      {showNextEpisodeOverlay && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goToNextEpisodeNow();
          }}
          className="absolute bottom-24 right-6 z-30 inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white text-black font-bold text-sm shadow-2xl hover:bg-zinc-200 transition-transform hover:scale-105"
        >
          <SkipForward className="w-4 h-4 fill-black" />
          {nextEpisodeInfo
            ? `Próximo: T${nextEpisodeInfo.season} • E${nextEpisodeInfo.episode}`
            : 'Próximo Episódio'}{' '}
          ({Math.max(1, Math.ceil(duration - currentTime))}s)
        </button>
      )}

      {/* Top Gradient & Header */}
      <div
        className={`absolute top-0 left-0 right-0 z-20 p-4 sm:p-6 bg-gradient-to-b from-black/85 via-black/40 to-transparent transition-opacity duration-300 flex items-center justify-between gap-4 ${
          controlsVisible && !isInitialLoading && !mediaError
            ? 'opacity-100'
            : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              persistProgress();
              onBack();
            }}
            className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
            aria-label="Voltar"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-white truncate">{title}</h1>
            <p className="text-xs text-zinc-300 truncate">
              {season !== undefined && episode !== undefined
                ? `T${season} • E${episode}${episodeTitle ? ` — ${episodeTitle}` : ''}`
                : streamName || 'Reproduzindo'}
            </p>
          </div>
        </div>

        {/* Discrete External Fallback Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void handleCopyStream();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-zinc-100"
            title="Copiar Link do Stream"
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Copiar Link</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openExternal('vlc');
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-zinc-100"
            title="Abrir em Player Externo (VLC)"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">VLC</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openExternal('infuse');
            }}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-zinc-100"
            title="Abrir no Infuse"
          >
            Infuse
          </button>
        </div>
      </div>

      {/* Mobile Center Touch Controls Overlay */}
      {!mediaError &&
        !isInitialLoading &&
        !isBuffering &&
        !hasEnded &&
        controlsVisible &&
        !showSubMenu &&
        !showStreamSwitcher &&
        !showSpeedMenu && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            if (isMobileViewport()) {
              setControlsVisible(false);
            }
          }}
          className="md:hidden absolute inset-0 z-10 flex items-center justify-center gap-8 pointer-events-auto"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              skipBy(-10);
            }}
            className="p-3.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white active:scale-95 transition-transform"
            aria-label="Voltar 10 segundos"
          >
            <RotateCcw className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePlay();
            }}
            className="p-5 rounded-full bg-white/95 text-black shadow-2xl active:scale-95 transition-transform"
            aria-label={playing ? 'Pausar' : 'Reproduzir'}
          >
            {playing ? <Pause className="w-7 h-7 fill-black" /> : <Play className="w-7 h-7 fill-black ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              skipBy(10);
            }}
            className="p-3.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white active:scale-95 transition-transform"
            aria-label="Avançar 10 segundos"
          >
            <RotateCw className="w-6 h-6" />
          </button>
        </div>
      )}

      {/* Bottom Controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute bottom-0 left-0 right-0 z-20 px-4 sm:px-6 pb-4 pt-12 bg-gradient-to-t from-black/90 via-black/55 to-transparent transition-opacity duration-300 space-y-3 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Seek Bar */}
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-zinc-200 w-14 text-right">
            {formatClock(currentTime)}
          </span>
          <div className="relative flex-1 h-2 group flex items-center">
            <div className="absolute inset-0 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full bg-white/25"
                style={{ width: duration > 0 ? `${(bufferedEnd / duration) * 100}%` : '0%' }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : Math.max(currentTime, 100)}
              step={0.5}
              value={currentTime}
              onChange={(e) => {
                const next = Number(e.target.value);
                hasAppliedInitialSeekRef.current = true;
                hasPlaybackProgressedRef.current = true;
                if (videoRef.current) videoRef.current.currentTime = next;
                currentTimeRef.current = next;
                setCurrentTime(next);
              }}
              className="relative z-10 w-full accent-violet-500 cursor-pointer h-1.5"
            />
          </div>
          <span className="text-xs font-mono text-zinc-400 w-14">
            {formatClock(duration)}
          </span>
        </div>

        {/* Action Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="p-2.5 rounded-xl bg-white text-black hover:bg-zinc-200 transition-colors"
              aria-label={playing ? 'Pausar' : 'Reproduzir'}
            >
              {playing ? <Pause className="w-5 h-5 fill-black" /> : <Play className="w-5 h-5 fill-black ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={() => skipBy(-10)}
              className="p-2 rounded-xl text-white hover:bg-white/10 transition-colors flex items-center gap-1 text-xs"
              title="Voltar 10s"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="hidden sm:inline">10s</span>
            </button>

            <button
              type="button"
              onClick={() => skipBy(10)}
              className="p-2 rounded-xl text-white hover:bg-white/10 transition-colors flex items-center gap-1 text-xs"
              title="Avançar 10s"
            >
              <RotateCw className="w-4 h-4" />
              <span className="hidden sm:inline">10s</span>
            </button>

            {hasNextEpisode && onNextEpisode && (
              <button
                type="button"
                onClick={goToNextEpisodeNow}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors"
                title={
                  nextEpisodeInfo
                    ? `Próximo episódio: T${nextEpisodeInfo.season} • E${nextEpisodeInfo.episode}`
                    : 'Próximo episódio'
                }
              >
                <SkipForward className="w-4 h-4" />
                <span className="hidden sm:inline">
                  {nextEpisodeInfo ? `Próx. E${nextEpisodeInfo.episode}` : 'Próximo Ep'}
                </span>
              </button>
            )}

            {/* Volume */}
            <div className="hidden sm:flex items-center gap-2 ml-1">
              <button
                type="button"
                onClick={() => {
                  if (!videoRef.current) return;
                  videoRef.current.muted = !muted;
                  setMuted(!muted);
                }}
                className="p-2 rounded-xl text-white hover:bg-white/10"
              >
                {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setVolume(val);
                  if (videoRef.current) {
                    videoRef.current.volume = val;
                    videoRef.current.muted = val === 0;
                    setMuted(val === 0);
                  }
                }}
                className="w-20 accent-white cursor-pointer"
              />
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 relative">
            {/* Playback Speed */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  pokeControls();
                  setShowSpeedMenu((v) => !v);
                  setShowSubMenu(false);
                  setShowStreamSwitcher(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold text-white hover:bg-white/10"
                title="Velocidade de reprodução"
              >
                <Gauge className="w-4 h-4" />
                <span>{playbackRate}x</span>
              </button>
              {showSpeedMenu && (
                <div className="absolute bottom-12 right-0 nv-glass rounded-xl p-1.5 space-y-0.5 min-w-[90px]">
                  {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => {
                        setPlaybackRate(rate);
                        if (videoRef.current) videoRef.current.playbackRate = rate;
                        void updateSettings({ defaultPlaybackRate: rate });
                        setShowSpeedMenu(false);
                      }}
                      className={`w-full px-3 py-1.5 rounded-lg text-xs text-left ${
                        playbackRate === rate ? 'bg-violet-600 text-white' : 'text-zinc-200 hover:bg-white/10'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Stream Switcher */}
            <button
              type="button"
              onClick={() => {
                pokeControls();
                setShowStreamSwitcher((v) => !v);
                setShowSubMenu(false);
                setShowSpeedMenu(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                showStreamSwitcher ? 'bg-violet-600 text-white' : 'text-white hover:bg-white/10'
              }`}
              title="Trocar Stream"
            >
              <Layers className="w-4 h-4" />
              <span className="hidden md:inline">Streams</span>
            </button>

            {/* Subtitles */}
            <button
              type="button"
              onClick={() => {
                pokeControls();
                setShowSubMenu((v) => !v);
                setShowStreamSwitcher(false);
                setShowSpeedMenu(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                showSubMenu || selectedSubId ? 'bg-violet-600 text-white' : 'text-white hover:bg-white/10'
              }`}
              title="Legendas"
            >
              <Subtitles className="w-4 h-4" />
              <span className="hidden md:inline">Legendas</span>
            </button>

            {/* Picture-in-Picture */}
            <button
              type="button"
              onClick={() => void togglePiP()}
              className="p-2 rounded-xl text-white hover:bg-white/10"
              title="Picture-in-Picture"
              aria-label="Picture-in-Picture"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>

            {/* Fullscreen */}
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="p-2 rounded-xl text-white hover:bg-white/10"
              title="Tela Cheia"
              aria-label="Tela Cheia"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Drawers */}
      <SubtitleMenu
        open={showSubMenu}
        onClose={() => setShowSubMenu(false)}
        addonSubtitles={mergedAddonSubtitles}
        localSubtitles={localSubtitles}
        selectedSubtitleId={selectedSubId}
        loadingSubtitles={loadingSubs}
        loadingActiveSub={loadingActiveSub}
        onSelectSubtitle={(opt) => void handleSelectSubtitle(opt)}
        onUploadLocalFile={(file) => void handleUploadLocalSubtitle(file)}
      />

      <StreamSwitcher
        open={showStreamSwitcher}
        onClose={() => setShowStreamSwitcher(false)}
        groups={streamGroups}
        currentStreamUrl={streamUrl}
        onSelectStream={(s) => {
          autoFallbackCountRef.current = 0;
          onSwitchStream(s);
        }}
      />
    </div>
  );
}
