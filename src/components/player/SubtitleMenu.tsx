import { useRef } from 'react';
import { Upload, X, Check, Clock, Loader2 } from 'lucide-react';
import type { AddonSubtitleResult } from '../../hooks/useStremioQueries';
import type { AutoSubtitleLanguage, SubtitleSettings } from '../../types/app';
import { useAppStore } from '../../store/useAppStore';

export interface ActiveSubtitleOption {
  id: string;
  label: string;
  lang: string;
  url?: string;
  isLocal?: boolean;
}

interface SubtitleMenuProps {
  open: boolean;
  onClose: () => void;
  addonSubtitles: AddonSubtitleResult[];
  localSubtitles: ActiveSubtitleOption[];
  selectedSubtitleId: string | null;
  loadingSubtitles: boolean;
  loadingActiveSub: boolean;
  onSelectSubtitle: (option: ActiveSubtitleOption | null) => void;
  onUploadLocalFile: (file: File) => void;
}

export function SubtitleMenu({
  open,
  onClose,
  addonSubtitles,
  localSubtitles,
  selectedSubtitleId,
  loadingSubtitles,
  loadingActiveSub,
  onSelectSubtitle,
  onUploadLocalFile,
}: SubtitleMenuProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const settings = useAppStore((s) => s.profileData.settings);
  const subtitleSettings = settings.subtitleSettings;
  const updateSubtitleSettings = useAppStore((s) => s.updateSubtitleSettings);
  const updateSettings = useAppStore((s) => s.updateSettings);

  if (!open) return null;

  const updateDelay = (deltaMs: number) => {
    void updateSubtitleSettings({ delayMs: subtitleSettings.delayMs + deltaMs });
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute bottom-20 left-3 right-3 sm:left-auto sm:right-4 z-40 sm:w-[390px] max-h-[70vh] rounded-2xl bg-[#0F0F14]/95 backdrop-blur-2xl border border-white/15 shadow-2xl flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <h3 className="text-sm font-semibold text-white">Legendas & Sincronização</h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-zinc-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 overflow-y-auto space-y-5 text-xs">
        {/* Track Selection */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-zinc-400 font-medium uppercase tracking-wider text-[10px]">
              Faixas disponíveis
            </span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 text-violet-300 hover:text-violet-200 font-medium"
            >
              <Upload className="w-3.5 h-3.5" />
              Enviar .SRT / .VTT
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".srt,.vtt,.ass,.ssa"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadLocalFile(f);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
            <span className="text-zinc-400 text-[11px]">Automática ao iniciar</span>
            <select
              value={settings.autoSubtitleLanguage ?? 'pob'}
              onChange={(e) =>
                void updateSettings({
                  autoSubtitleLanguage: e.target.value as AutoSubtitleLanguage,
                })
              }
              className="bg-[#09090B] border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:border-violet-500"
            >
              <option value="pob">PT-BR</option>
              <option value="por">PT-PT</option>
              <option value="eng">Inglês</option>
              <option value="spa">Espanhol</option>
              <option value="off">Desativada</option>
            </select>
          </div>

          <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
            <button
              type="button"
              onClick={() => onSelectSubtitle(null)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${
                selectedSubtitleId === null
                  ? 'bg-violet-600/25 border border-violet-500/40 text-white'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300'
              }`}
            >
              <span>Desativadas</span>
              {selectedSubtitleId === null && <Check className="w-3.5 h-3.5 text-violet-300" />}
            </button>

            {localSubtitles.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => onSelectSubtitle(sub)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-colors ${
                  selectedSubtitleId === sub.id
                    ? 'bg-violet-600/25 border border-violet-500/40 text-white'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300'
                }`}
              >
                <span className="truncate">{sub.label} (Local)</span>
                {selectedSubtitleId === sub.id && <Check className="w-3.5 h-3.5 text-violet-300" />}
              </button>
            ))}

            {loadingSubtitles && (
              <div className="flex items-center gap-2 py-2 px-3 text-zinc-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Buscando legendas nos addons...
              </div>
            )}

            {addonSubtitles.map((sub) => {
              const optionId = `${sub.addonId}:${sub.id}`;
              const isSelected = selectedSubtitleId === optionId;
              return (
                <button
                  key={optionId}
                  type="button"
                  onClick={() =>
                    onSelectSubtitle({
                      id: optionId,
                      label: sub.label || `${sub.lang.toUpperCase()} — ${sub.addonName}`,
                      lang: sub.lang,
                      url: sub.url,
                    })
                  }
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition-colors text-left gap-2 ${
                    isSelected
                      ? 'bg-violet-600/25 border border-violet-500/40 text-white'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300'
                  }`}
                >
                  <span className="truncate">
                    <strong className="uppercase text-violet-300 mr-1.5">{sub.lang}</strong>
                    {sub.label || sub.addonName}
                  </span>
                  {isSelected &&
                    (loadingActiveSub ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Check className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                    ))}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sync Delay */}
        <div className="space-y-2 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between text-zinc-300">
            <span className="flex items-center gap-1.5 font-medium">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              Sincronização (Delay)
            </span>
            <span className="font-mono text-white">
              {subtitleSettings.delayMs > 0 ? `+${subtitleSettings.delayMs}` : subtitleSettings.delayMs} ms
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() => updateDelay(-500)}
              className="py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200"
            >
              -500ms
            </button>
            <button
              type="button"
              onClick={() => updateDelay(-100)}
              className="py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200"
            >
              -100ms
            </button>
            <button
              type="button"
              onClick={() => void updateSubtitleSettings({ delayMs: 0 })}
              className="py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300"
            >
              0ms
            </button>
            <button
              type="button"
              onClick={() => updateDelay(100)}
              className="py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200"
            >
              +100ms
            </button>
            <button
              type="button"
              onClick={() => updateDelay(500)}
              className="py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200"
            >
              +500ms
            </button>
          </div>
        </div>

        {/* Visual Appearance */}
        <div className="space-y-3 pt-2 border-t border-white/10">
          <div>
            <div className="flex justify-between text-zinc-300 mb-1">
              <span>Tamanho da fonte</span>
              <span>{subtitleSettings.fontSize}px</span>
            </div>
            <input
              type="range"
              min={14}
              max={42}
              value={subtitleSettings.fontSize}
              onChange={(e) =>
                void updateSubtitleSettings({ fontSize: Number(e.target.value) })
              }
              className="w-full accent-violet-500"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-zinc-300">Cor do texto</span>
            <div className="flex items-center gap-1.5">
              {(['#FFFFFF', '#FACC15', '#38BDF8', '#A7F3D0'] as const).map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => void updateSubtitleSettings({ textColor: color })}
                  style={{ backgroundColor: color }}
                  className={`w-5 h-5 rounded-full border ${
                    subtitleSettings.textColor === color
                      ? 'border-violet-400 scale-110'
                      : 'border-white/25'
                  }`}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between text-zinc-300 mb-1">
              <span>Fundo</span>
              <span>{Math.round(subtitleSettings.backgroundOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={subtitleSettings.backgroundOpacity}
              onChange={(e) =>
                void updateSubtitleSettings({ backgroundOpacity: Number(e.target.value) })
              }
              className="w-full accent-violet-500"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-zinc-300">Contorno</span>
            <div className="flex gap-1">
              {(['shadow', 'outline', 'none'] as SubtitleSettings['edgeStyle'][]).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => void updateSubtitleSettings({ edgeStyle: style })}
                  className={`px-2 py-1 rounded-md capitalize ${
                    subtitleSettings.edgeStyle === style
                      ? 'bg-violet-600 text-white'
                      : 'bg-white/[0.06] text-zinc-300'
                  }`}
                >
                  {style === 'shadow' ? 'Sombra' : style === 'outline' ? 'Borda' : 'Nenhum'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
