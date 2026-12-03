import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ExternalLink, Layers, Play } from 'lucide-react';

interface PlayerLoadingOverlayProps {
  title: string;
  subtitle?: string;
  backdropUrl?: string;
  statusText: string;
  iosMkvWarning?: boolean;
  onBack?: () => void;
  onManualPlay?: () => void;
  onSwitchStream?: () => void;
  onOpenVlc?: () => void;
  onOpenInfuse?: () => void;
}

export function PlayerLoadingOverlay({
  title,
  subtitle,
  backdropUrl,
  statusText,
  iosMkvWarning,
  onBack,
  onManualPlay,
  onSwitchStream,
  onOpenVlc,
  onOpenInfuse,
}: PlayerLoadingOverlayProps) {
  const [showSlowHint, setShowSlowHint] = useState(false);

  useEffect(() => {
    setShowSlowHint(false);
    const timer = window.setTimeout(() => setShowSlowHint(true), 4000);
    return () => window.clearTimeout(timer);
  }, [statusText]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
      onClick={(e) => e.stopPropagation()}
      className="absolute inset-0 z-20 bg-[#09090B] flex flex-col items-center justify-center p-6 overflow-hidden"
    >
      {/* Blurred Cinematic Backdrop */}
      {backdropUrl && (
        <img
          src={backdropUrl}
          alt={title}
          className="absolute inset-0 w-full h-full object-cover scale-105 opacity-35 blur-xl"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/70 to-[#09090B]/80" />
      <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[380px] h-[380px] bg-violet-600/20 blur-[120px] rounded-full" />

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="absolute top-5 left-5 z-30 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl nv-glass text-xs sm:text-sm font-medium text-white hover:bg-white/15"
        >
          <ArrowLeft className="w-4 h-4" /> Voltar
        </button>
      )}

      <div className="relative z-10 flex flex-col items-center text-center max-w-md space-y-6">
        {/* Nuvio Orbital Spinner */}
        <div className="relative w-20 h-20 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-2 border-white/10" />
          <div
            className="absolute inset-0 rounded-full border-2 border-transparent border-t-violet-500 border-r-cyan-400 animate-spin"
            style={{ animationDuration: '1s' }}
          />
          <div
            className="absolute inset-2 rounded-full border border-transparent border-b-violet-400/60 animate-spin"
            style={{ animationDuration: '1.8s', animationDirection: 'reverse' }}
          />
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-violet-600/35 animate-pulse">
            <span className="font-display font-extrabold text-white text-lg">N</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs sm:text-sm text-zinc-300">{subtitle}</p>
          )}
        </div>

        <div className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full nv-glass text-xs font-medium text-zinc-200">
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
          <span>{statusText}</span>
        </div>

        {(showSlowHint || iosMkvWarning) && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="pt-2 space-y-3"
          >
            <p className="text-xs text-zinc-300 leading-relaxed max-w-sm">
              {iosMkvWarning
                ? 'Arquivos .mkv não são reproduzidos nativamente pelo Safari do iPhone. Abra no Infuse/VLC ou escolha uma fonte .mp4.'
                : 'No celular, o navegador pode pausar o início automático ou a fonte estar em formato incompatível.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {onManualPlay && (
                <button
                  type="button"
                  onClick={onManualPlay}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-black text-xs font-bold shadow-lg"
                >
                  <Play className="w-3.5 h-3.5 fill-black" /> Tocar Agora
                </button>
              )}
              {onOpenInfuse && (
                <button
                  type="button"
                  onClick={onOpenInfuse}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Abrir no Infuse
                </button>
              )}
              {onOpenVlc && (
                <button
                  type="button"
                  onClick={onOpenVlc}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-bold text-black"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Abrir no VLC
                </button>
              )}
              {onSwitchStream && (
                <button
                  type="button"
                  onClick={onSwitchStream}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-xs font-semibold text-zinc-200"
                >
                  <Layers className="w-3.5 h-3.5" /> Trocar Stream
                </button>
              )}
            </div>
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}
