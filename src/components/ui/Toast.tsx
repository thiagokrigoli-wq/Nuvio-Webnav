import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  return (
    <div className="fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:right-4 z-50 flex flex-col gap-2 max-w-sm sm:w-full pointer-events-none">
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="pointer-events-auto nv-glass rounded-xl px-4 py-3 shadow-2xl flex items-center gap-3 text-sm"
          >
            {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
            {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
            {toast.type === 'info' && <Info className="w-4 h-4 text-violet-400 shrink-0" />}
            <span className="flex-1 text-zinc-100 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="text-zinc-400 hover:text-white transition-colors"
              aria-label="Fechar notificação"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Badge({
  children,
  variant = 'default',
  className = '',
}: {
  children: ReactNode;
  variant?: 'default' | 'primary' | 'cyan' | 'emerald' | 'amber' | 'rose';
  className?: string;
}) {
  const styles: Record<string, string> = {
    default: 'bg-white/[0.06] text-zinc-200 border-white/[0.09]',
    primary: 'bg-violet-500/20 text-violet-200 border-violet-500/35',
    cyan: 'bg-cyan-500/20 text-cyan-200 border-cyan-500/35',
    emerald: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/35',
    amber: 'bg-amber-500/20 text-amber-200 border-amber-500/35',
    rose: 'bg-rose-500/20 text-rose-200 border-rose-500/35',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold tracking-wide border ${styles[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
