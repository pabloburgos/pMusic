import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Sparkles, X } from 'lucide-react';
import {
  APP_VERSION,
  applyAvailableUpdate,
  type AvailableUpdateInfo,
} from '../utils/app-updater.ts';
import { PMusicLogo } from './PMusicLogo.tsx';

export interface UpdateModalProps {
  update: AvailableUpdateInfo | null;
  onDismiss: () => void;
}

/**
 * Interactive Liner-style update prompt & progress modal shown when a newer pMusic
 * release is detected so updates only begin after explicit user confirmation.
 */
export const UpdateModal: React.FC<UpdateModalProps> = React.memo(({ update, onDismiss }) => {
  const [phase, setPhase] = useState<'prompt' | 'updating' | 'error'>('prompt');
  const [progress, setProgress] = useState<{ percent: number; message: string }>({
    percent: 8,
    message: 'Preparando descarga…',
  });
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    setPhase('prompt');
    setProgress({
      percent: 8,
      message: update ? `Descargando pMusic v${update.version}…` : 'Preparando descarga…',
    });
    setErrorMsg('');
  }, [update?.version]);

  useEffect(() => {
    if (!update || phase !== 'prompt') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [update, phase, onDismiss]);

  if (!update || typeof document === 'undefined') return null;

  const pct = Math.max(4, Math.min(100, Math.round(progress.percent)));

  const startUpdate = async () => {
    setPhase('updating');
    setErrorMsg('');
    setProgress({
      percent: 8,
      message: `Descargando pMusic v${update.version}…`,
    });
    const res = await applyAvailableUpdate(update, (next) => {
      setProgress(next);
    });
    if (!res.ok) {
      setErrorMsg(res.error || 'No se pudo completar la actualización.');
      setPhase('error');
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-end justify-center sm:items-center sm:p-4">
      <div
        aria-hidden="true"
        onClick={() => {
          if (phase !== 'updating') onDismiss();
        }}
        className="pm-spotlight-backdrop absolute inset-0 bg-black/80 backdrop-blur-md"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          phase === 'updating'
            ? 'Actualizando pMusic'
            : 'Actualización disponible de pMusic'
        }
        data-testid="update-modal"
        className="pm-hud-dark pm-modal-pop relative z-10 w-full max-w-[440px] overflow-hidden rounded-t-[24px] bg-[#141414] p-6 shadow-[0_28px_80px_rgba(0,0,0,0.88)] sm:rounded-[22px]"
      >
        {phase === 'prompt' && (
          <div data-testid="update-prompt-modal" className="pm-heading-swap space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#1E1E1E] px-3 py-1.5 text-[11px] font-bold tracking-wide text-white">
                <PMusicLogo variant="mark" size={14} color="#FFFFFF" />
                <span>v{APP_VERSION}</span>
                <span className="text-white/40">→</span>
                <span className="text-[var(--pm-liner-heading-accent)]">
                  v{update.version}
                </span>
              </div>
              <button
                type="button"
                aria-label="Cerrar aviso de actualización"
                onClick={onDismiss}
                className="pm-compact-btn pm-pressable flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#8C8C8C] transition hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#9A9A9A]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--pm-liner-heading-accent)]" />
                <span>Nueva versión lista</span>
              </div>
              <h2 className="text-[20px] font-black leading-[1.15] tracking-tight text-white">
                ¿Hay una actualización disponible, quieres actualizar?
              </h2>
              <p className="text-[13px] leading-relaxed text-[#A6A6A6]">
                La versión <span className="font-bold text-white">pMusic v{update.version}</span>{' '}
                ya está disponible con mejoras visuales, animaciones y correcciones.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                data-testid="update-dismiss-btn"
                onClick={onDismiss}
                className="pm-pressable rounded-[12px] bg-[#242424] py-2.5 text-sm font-bold text-white transition hover:bg-[#303030]"
              >
                Ahora no
              </button>
              <button
                type="button"
                data-testid="update-confirm-btn"
                onClick={() => void startUpdate()}
                className="pm-accent-pill pm-pressable inline-flex items-center justify-center gap-2 rounded-[12px] py-2.5 text-sm"
              >
                <Download className="h-4 w-4" />
                <span>Actualizar</span>
              </button>
            </div>
          </div>
        )}

        {phase === 'updating' && (
          <div
            data-testid="update-progress-view"
            className="pm-panel-slide-from-right space-y-5 py-1"
          >
            <div className="flex items-center gap-3.5">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#1E1E1E]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[14px] opacity-40 blur-md"
                  style={{ background: 'var(--pm-liner-heading-accent)' }}
                />
                <PMusicLogo variant="mark" size={22} color="#FFFFFF" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-[19px] font-black leading-tight text-white">
                  Actualizando pMusic…
                </h2>
                <p className="mt-0.5 truncate text-xs font-medium text-[#A6A6A6]">
                  Instalando versión v{update.version}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 rounded-[14px] bg-[#1A1A1A] p-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-white">{progress.message}</span>
                <span
                  data-testid="update-progress-percent"
                  className="tabular-nums shrink-0 font-mono font-bold text-[var(--pm-liner-heading-accent)]"
                >
                  {pct}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                data-testid="update-progress-bar"
                className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#2A2A2A]"
              >
                <div
                  className="pm-update-bar-sheen h-full rounded-full transition-[width] duration-300 ease-out"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: 'var(--pm-liner-heading-accent)',
                  }}
                />
              </div>
            </div>

            <p className="text-center text-[11.5px] font-medium text-[#7E7E7E]">
              No cierres pMusic hasta que finalice la actualización.
            </p>
          </div>
        )}

        {phase === 'error' && (
          <div data-testid="update-error-view" className="pm-heading-swap space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-[18px] font-black text-white">
                No se pudo actualizar ahora
              </h2>
              <p className="text-xs leading-relaxed text-[#A6A6A6]">{errorMsg}</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onDismiss}
                className="pm-pressable rounded-[12px] bg-[#242424] py-2.5 text-sm font-bold text-white transition hover:bg-[#303030]"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => void startUpdate()}
                className="pm-accent-pill pm-pressable rounded-[12px] py-2.5 text-sm font-bold"
              >
                Reintentar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
});
UpdateModal.displayName = 'UpdateModal';
