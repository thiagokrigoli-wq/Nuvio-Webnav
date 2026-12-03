import { useEffect, useMemo, useState } from 'react';
import { X, Check, Loader2, CheckCircle2 } from 'lucide-react';
import type { StremioStream } from '../../types/stremio';
import type { InstalledAddon } from '../../types/app';
import {
  evaluateStreamCompatibility,
  matchesPreferredLanguage,
  parseStreamMetadata,
  scoreStreamPreference,
} from '../../services/streamParser';
import { Badge } from '../ui/Toast';
import { useAppStore } from '../../store/useAppStore';

interface StreamSwitcherProps {
  open: boolean;
  onClose: () => void;
  groups: Array<{
    addon: InstalledAddon;
    streams: StremioStream[];
    isLoading: boolean;
  }>;
  currentStreamUrl: string;
  onSelectStream: (stream: StremioStream) => void;
}

export function StreamSwitcher({
  open,
  onClose,
  groups,
  currentStreamUrl,
  onSelectStream,
}: StreamSwitcherProps) {
  const settings = useAppStore((s) => s.profileData.settings);
  const failedStreamUrls = useAppStore((s) => s.failedStreamUrls);
  const torboxEnabled = Boolean(settings.torboxApiKey?.trim());
  const canResolveP2p = Boolean(
    settings.torrentServerEnabled || (torboxEnabled && settings.corsProxyEnabled),
  );

  const [selectedAddonId, setSelectedAddonId] = useState<string>('all');
  const [onlyCompatible, setOnlyCompatible] = useState(false);

  useEffect(() => {
    if (selectedAddonId !== 'all' && !groups.some((g) => g.addon.id === selectedAddonId)) {
      setSelectedAddonId('all');
    }
  }, [groups, selectedAddonId]);

  const addonCounts = useMemo(
    () =>
      groups.map((g) => ({
        id: g.addon.id,
        name: g.addon.manifest.name,
        isLoading: g.isLoading,
        count: g.streams.filter((s) => Boolean(s.url || (torboxEnabled && s.infoHash))).length,
      })),
    [groups, torboxEnabled],
  );

  const allItems = useMemo(() => {
    const filteredGroups =
      selectedAddonId === 'all'
        ? groups
        : groups.filter((g) => g.addon.id === selectedAddonId);

    const mapped = filteredGroups.flatMap((g) =>
      g.streams
        .filter((s) => Boolean(s.url || (torboxEnabled && s.infoHash)))
        .map((s) => {
          const parsed = parseStreamMetadata(s);
          const compat = evaluateStreamCompatibility(s, parsed, canResolveP2p);
          const failedReason = s.url ? failedStreamUrls[s.url] : undefined;
          const sortScore = failedReason
            ? -1
            : scoreStreamPreference(s, parsed, canResolveP2p, {
                preferredAudioLanguage: settings.preferredAudioLanguage,
                preferredQuality: settings.preferredQuality,
              });
          return {
            addonId: g.addon.id,
            addonName: g.addon.manifest.name,
            stream: s,
            parsed,
            compat,
            failedReason,
            effectiveCompatible: !failedReason && compat.compatible,
            isPreferredLang: matchesPreferredLanguage(parsed, settings.preferredAudioLanguage),
            sortScore,
          };
        }),
    );

    mapped.sort((a, b) => b.sortScore - a.sortScore);
    return mapped;
  }, [
    groups,
    selectedAddonId,
    torboxEnabled,
    canResolveP2p,
    failedStreamUrls,
    settings.preferredAudioLanguage,
    settings.preferredQuality,
  ]);

  if (!open) return null;

  const isLoading = groups.some((g) => g.isLoading);
  const totalCount = addonCounts.reduce((acc, a) => acc + a.count, 0);
  const compatibleCount = allItems.filter((i) => i.effectiveCompatible).length;
  const visibleItems = onlyCompatible
    ? allItems.filter((i) => i.effectiveCompatible)
    : allItems;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute bottom-20 right-3 left-3 sm:left-auto sm:right-4 z-40 sm:w-[440px] max-h-[72vh] rounded-2xl bg-[#0F0F14]/95 backdrop-blur-2xl border border-white/15 shadow-2xl flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <h3 className="text-sm font-semibold text-white">Trocar Fonte de Stream</h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-zinc-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Addon Selector Tabs + Compatibility Filter */}
      <div className="px-3 py-2.5 border-b border-white/10 space-y-2 bg-black/25">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedAddonId('all')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition-colors ${
              selectedAddonId === 'all'
                ? 'bg-violet-600 text-white'
                : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
            }`}
          >
            Todos ({totalCount})
          </button>
          {addonCounts.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setSelectedAddonId(a.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition-colors ${
                selectedAddonId === a.id
                  ? 'bg-violet-600 text-white'
                  : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
              }`}
            >
              <span>{a.name}</span>
              <span className="opacity-75">({a.count})</span>
              {a.isLoading && <Loader2 className="w-3 h-3 animate-spin" />}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setOnlyCompatible((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
            onlyCompatible
              ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-200'
              : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:text-white'
          }`}
        >
          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
          Apenas compatíveis ({compatibleCount})
        </button>
      </div>

      <div className="p-3 overflow-y-auto space-y-2">
        {isLoading && visibleItems.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
            Carregando streams...
          </div>
        ) : visibleItems.length === 0 ? (
          <p className="text-xs text-zinc-400 text-center py-6">
            Nenhum stream encontrado para este filtro/addon.
          </p>
        ) : (
          visibleItems.map(({ addonId, addonName, stream, parsed, compat, failedReason, isPreferredLang }, idx) => {
            const active = stream.url === currentStreamUrl;
            return (
              <button
                key={`${addonId}-${idx}-${stream.url || stream.infoHash || idx}`}
                type="button"
                onClick={() => {
                  onSelectStream(stream);
                  onClose();
                }}
                className={`w-full text-left p-3 rounded-xl border transition-colors ${
                  active
                    ? 'bg-violet-600/20 border-violet-500/50'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.07]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white truncate">
                    {parsed.cleanTitle} • {addonName}
                  </span>
                  {active && <Check className="w-4 h-4 text-violet-400 shrink-0" />}
                </div>
                <p className="text-[11px] text-zinc-400 line-clamp-1 mt-0.5">
                  {parsed.cleanDescription}
                </p>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {parsed.fileExtension && (
                    <Badge
                      variant={
                        parsed.fileExtension === 'MP4' || parsed.fileExtension === 'HLS'
                          ? 'cyan'
                          : parsed.fileExtension === 'MKV'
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
                    <Badge variant="emerald">Compatível</Badge>
                  ) : (
                    compat.reason && (
                      <Badge variant={compat.level === 'uncertain' ? 'amber' : 'rose'}>
                        {compat.reason}
                      </Badge>
                    )
                  )}
                  {parsed.resolution && <Badge variant="cyan">{parsed.resolution}</Badge>}
                  {parsed.hdr && <Badge variant="amber">{parsed.hdr}</Badge>}
                  {parsed.isCached && <Badge variant="emerald">{parsed.debridService || 'Cached'}</Badge>}
                  {isPreferredLang && <Badge variant="primary">Preferido</Badge>}
                  {parsed.sizeLabel && <Badge>{parsed.sizeLabel}</Badge>}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
