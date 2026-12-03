import { X, Check, Loader2 } from 'lucide-react';
import type { StremioStream } from '../../types/stremio';
import type { InstalledAddon } from '../../types/app';
import { parseStreamMetadata } from '../../services/streamParser';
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
  const torboxEnabled = useAppStore((s) => Boolean(s.profileData.settings.torboxApiKey?.trim()));
  if (!open) return null;

  const isLoading = groups.some((g) => g.isLoading);
  const items = groups.flatMap((g) =>
    g.streams
      .filter((s) => Boolean(s.url || (torboxEnabled && s.infoHash)))
      .map((s) => ({ addonName: g.addon.manifest.name, stream: s })),
  );

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute bottom-20 right-4 z-40 w-[340px] sm:w-[420px] max-h-[65vh] rounded-2xl nv-glass shadow-2xl flex flex-col overflow-hidden"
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

      <div className="p-3 overflow-y-auto space-y-2">
        {isLoading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
            Carregando streams...
          </div>
        ) : items.length === 0 ? (
          <p className="text-xs text-zinc-400 text-center py-6">
            Nenhum stream alternativo encontrado.
          </p>
        ) : (
          items.map(({ addonName, stream }, idx) => {
            const parsed = parseStreamMetadata(stream);
            const active = stream.url === currentStreamUrl;
            return (
              <button
                key={`${addonName}-${idx}-${stream.url}`}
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
                  {parsed.resolution && <Badge variant="cyan">{parsed.resolution}</Badge>}
                  {parsed.hdr && <Badge variant="amber">{parsed.hdr}</Badge>}
                  {parsed.isCached && <Badge variant="emerald">{parsed.debridService || 'Cached'}</Badge>}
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
