import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useAppStore } from '../store/useAppStore';
import {
  addonSupportsResource,
  catalogRequiresExtra,
  catalogSupportsExtra,
  fetchCatalog,
  fetchMeta,
  fetchStreams,
  fetchSubtitles,
} from '../services/stremioClient';
import { CINEMETA_FALLBACK_MANIFEST, CINEMETA_URL } from '../services/storageService';
import type { InstalledAddon } from '../types/app';
import type { StremioMetaDetail, StremioMetaPreview, StremioStream, StremioSubtitle } from '../types/stremio';

export function useCorsConfig() {
  const settings = useAppStore((s) => s.profileData.settings);
  return useMemo(
    () => ({
      enabled: settings.corsProxyEnabled,
      proxyUrl: settings.corsProxyUrl,
    }),
    [settings.corsProxyEnabled, settings.corsProxyUrl],
  );
}

export function useAddonCatalog(
  addon: InstalledAddon | undefined,
  type: string,
  catalogId: string,
  extra?: Record<string, string | number | undefined>,
  enabled = true,
) {
  const cors = useCorsConfig();
  return useQuery({
    queryKey: [
      'catalog',
      addon?.id,
      addon?.transportUrl,
      type,
      catalogId,
      extra,
      cors.enabled,
      cors.proxyUrl,
    ],
    queryFn: ({ signal }) => fetchCatalog(addon!, type, catalogId, extra, cors, signal),
    enabled: Boolean(addon && addon.enabled && enabled),
    staleTime: 1000 * 60 * 10,
  });
}

export function useMetaDetail(type: string | undefined, id: string | undefined) {
  const addons = useAppStore((s) => s.profileData.addons);
  const cors = useCorsConfig();

  const metaAddons = useMemo(
    () =>
      addons.filter(
        (a) => a.enabled && type && id && addonSupportsResource(a, 'meta', type, id),
      ),
    [addons, type, id],
  );

  return useQuery<StremioMetaDetail>({
    queryKey: [
      'meta',
      type,
      id,
      metaAddons.map((a) => `${a.id}:${a.transportUrl}`),
      cors.enabled,
      cors.proxyUrl,
    ],
    enabled: Boolean(type && id),
    staleTime: 1000 * 60 * 30,
    queryFn: async ({ signal }) => {
      let lastError: unknown = null;
      for (const addon of metaAddons) {
        if (signal.aborted) break;
        try {
          const res = await fetchMeta(addon, type!, id!, cors, signal);
          if (res?.meta) return res.meta;
        } catch (err) {
          if (signal.aborted) throw err;
          lastError = err;
        }
      }

      const hasCinemeta = metaAddons.some((a) => a.transportUrl === CINEMETA_URL);
      if (!signal.aborted && !hasCinemeta && (id!.startsWith('tt') || metaAddons.length === 0)) {
        try {
          const fallbackCinemeta: InstalledAddon = {
            id: CINEMETA_FALLBACK_MANIFEST.id,
            transportUrl: CINEMETA_URL,
            manifest: CINEMETA_FALLBACK_MANIFEST,
            enabled: true,
            installedAt: 0,
            isDefault: true,
          };
          const res = await fetchMeta(fallbackCinemeta, type!, id!, cors, signal);
          if (res?.meta) return res.meta;
        } catch (err) {
          if (signal.aborted) throw err;
          lastError = lastError ?? err;
        }
      }

      throw lastError ?? new Error('Metadados não encontrados nos addons ativos.');
    },
  });
}

export interface AddonStreamGroup {
  addon: InstalledAddon;
  streams: StremioStream[];
  error?: string;
}

export function useAddonStreams(type: string | undefined, id: string | undefined) {
  const addons = useAppStore((s) => s.profileData.addons);
  const cors = useCorsConfig();

  const streamAddons = useMemo(
    () =>
      addons.filter(
        (a) => a.enabled && type && id && addonSupportsResource(a, 'stream', type, id),
      ),
    [addons, type, id],
  );

  const queries = useQueries({
    queries: streamAddons.map((addon) => ({
      queryKey: ['streams', addon.id, addon.transportUrl, type, id, cors.enabled, cors.proxyUrl],
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<AddonStreamGroup> => {
        const res = await fetchStreams(addon, type!, id!, cors, signal);
        return {
          addon,
          streams: Array.isArray(res?.streams) ? res.streams : [],
        };
      },
      enabled: Boolean(type && id),
      staleTime: 1000 * 60 * 3,
    })),
  });

  const groups = useMemo(
    () =>
      queries.map((q, idx) => ({
        addon: streamAddons[idx],
        streams: q.data?.streams ?? [],
        error: q.error instanceof Error ? q.error.message : undefined,
        isLoading: q.isLoading,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      streamAddons,
      queries.map((q) => `${q.dataUpdatedAt}-${q.errorUpdatedAt}-${q.isLoading}-${q.isFetching}`).join('|'),
    ],
  );

  return {
    streamAddons,
    isLoading: queries.some((q) => q.isLoading),
    isFetching: queries.some((q) => q.isFetching),
    groups,
    refetchAll: () => Promise.all(queries.map((q) => q.refetch())),
  };
}

export interface AddonSubtitleResult extends StremioSubtitle {
  addonName: string;
  addonId: string;
}

export function useAddonSubtitles(
  type: string | undefined,
  id: string | undefined,
  extra?: { videoHash?: string; videoSize?: number; filename?: string },
) {
  const addons = useAppStore((s) => s.profileData.addons);
  const cors = useCorsConfig();

  const subtitleAddons = useMemo(
    () =>
      addons.filter(
        (a) => a.enabled && type && id && addonSupportsResource(a, 'subtitles', type, id),
      ),
    [addons, type, id],
  );

  const queries = useQueries({
    queries: subtitleAddons.map((addon) => ({
      queryKey: [
        'subtitles',
        addon.id,
        addon.transportUrl,
        type,
        id,
        extra?.filename,
        extra?.videoHash,
        extra?.videoSize,
        cors.enabled,
        cors.proxyUrl,
      ],
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<AddonSubtitleResult[]> => {
        const res = await fetchSubtitles(addon, type!, id!, extra, cors, signal);
        return (res?.subtitles ?? []).map((sub) => ({
          ...sub,
          addonName: addon.manifest.name,
          addonId: addon.id,
        }));
      },
      enabled: Boolean(type && id),
      staleTime: 1000 * 60 * 10,
    })),
  });

  const subtitles = useMemo(
    () => queries.flatMap((q) => q.data ?? []),
    [queries],
  );

  return {
    subtitleAddons,
    subtitles,
    isLoading: queries.some((q) => q.isLoading),
  };
}

export function useUnifiedSearch(queryText: string) {
  const addons = useAppStore((s) => s.profileData.addons);
  const cors = useCorsConfig();
  const trimmed = queryText.trim();

  const searchTargets = useMemo(() => {
    const targets: Array<{ addon: InstalledAddon; type: string; catalogId: string; catalogName: string }> = [];
    for (const addon of addons) {
      if (!addon.enabled) continue;
      for (const catalog of addon.manifest.catalogs ?? []) {
        if (catalogSupportsExtra(catalog, 'search')) {
          targets.push({
            addon,
            type: catalog.type,
            catalogId: catalog.id,
            catalogName: catalog.name ?? catalog.id,
          });
        }
      }
    }
    return targets;
  }, [addons]);

  const queries = useQueries({
    queries: searchTargets.map((target) => ({
      queryKey: [
        'search',
        target.addon.id,
        target.addon.transportUrl,
        target.type,
        target.catalogId,
        trimmed,
        cors.enabled,
        cors.proxyUrl,
      ],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchCatalog(target.addon, target.type, target.catalogId, { search: trimmed }, cors, signal),
      enabled: trimmed.length >= 2,
      staleTime: 1000 * 60 * 5,
    })),
  });

  const grouped = useMemo(() => {
    const moviesMap = new Map<string, StremioMetaPreview>();
    const seriesMap = new Map<string, StremioMetaPreview>();
    const othersMap = new Map<string, StremioMetaPreview>();

    queries.forEach((q, idx) => {
      const target = searchTargets[idx];
      const metas = q.data?.metas ?? [];
      for (const meta of metas) {
        const item = { ...meta, type: meta.type || target.type };
        if (item.type === 'movie') {
          if (!moviesMap.has(item.id)) moviesMap.set(item.id, item);
        } else if (item.type === 'series') {
          if (!seriesMap.has(item.id)) seriesMap.set(item.id, item);
        } else {
          if (!othersMap.has(item.id)) othersMap.set(item.id, item);
        }
      }
    });

    return {
      movies: Array.from(moviesMap.values()),
      series: Array.from(seriesMap.values()),
      others: Array.from(othersMap.values()),
    };
  }, [queries, searchTargets]);

  return {
    ...grouped,
    isLoading: trimmed.length >= 2 && queries.some((q) => q.isLoading),
    isFetching: trimmed.length >= 2 && queries.some((q) => q.isFetching),
    totalTargets: searchTargets.length,
  };
}

export function useBrowsableCatalogs() {
  const addons = useAppStore((s) => s.profileData.addons);
  return useMemo(() => {
    const list: Array<{
      addon: InstalledAddon;
      type: string;
      id: string;
      name: string;
      genres: string[];
      supportsSkip: boolean;
    }> = [];

    for (const addon of addons) {
      if (!addon.enabled) continue;
      for (const cat of addon.manifest.catalogs ?? []) {
        if (!addonSupportsResource(addon, 'catalog', cat.type)) continue;
        // Skip catalogs that strictly require search/other required extras without default browse
        const hasRequiredExtra =
          catalogRequiresExtra(cat, 'search') ||
          Boolean(cat.extra?.some((e) => e.isRequired)) ||
          Boolean(cat.extraRequired && cat.extraRequired.length > 0);
        if (hasRequiredExtra) continue;
        const genreExtra = cat.extra?.find((e) => e.name === 'genre');
        list.push({
          addon,
          type: cat.type,
          id: cat.id,
          name: cat.name || cat.id,
          genres: genreExtra?.options ?? [],
          supportsSkip: catalogSupportsExtra(cat, 'skip'),
        });
      }
    }
    return list;
  }, [addons]);
}
