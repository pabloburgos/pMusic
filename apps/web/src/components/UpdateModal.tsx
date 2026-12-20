import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Sparkles, X } from 'lucide-react';
import {
  APP_VERSION,
  applyAvailableUpdate,
  type AvailableUpdateInfo,
} from '../utils/app-updater.ts';
import { openExternalUrl } from '../platform/web-bridge.ts';
import { PMusicLogo } from './PMusicLogo.tsx';

export interface UpdateModalProps {
  update: AvailableUpdateInfo | null;
  onDismiss: () => void;
  autoStart?: boolean;
}

/**
 * Interactive Liner-style update prompt & progress modal shown when a newer pMusic
 * release is detected. Supports immediate auto-start on cold startup or user confirmation
 * when an update appears mid-session.
 */
export const UpdateModal: React.FC<UpdateModalProps> = React.memo(
  ({ update, onDismiss, autoStart = false }) => {
    const [phase, setPhase] = useState<'prompt' | 'updating' | 'error'>(() =>
      update && autoStart ? 'updating' : 'prompt'
    );
    const [progress, setProgress] = useState<{ percent: number; message: string }>({
      percent: 8,
      message: update ? `Descargando pMusic v${update.version}…` : 'Preparando descarga…',
    });
    const [errorMsg, setErrorMsg] = useState<string>('');
    const autoStartedVersionRef = useRef<string | null>(null);

    const startUpdate = async (targetUpdate: AvailableUpdateInfo) => {
      setPhase('updating');
      setErrorMsg('');
      setProgress({
        percent: 8,
        message: `Descargando pMusic v${targetUpdate.version}…`,
      });
      const res = await applyAvailableUpdate(targetUpdate, (next) => {
        setProgress(next);
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'No se pudo completar la actualización.');
        setPhase('error');
      }
    };

    useEffect(() => {
      if (!update) {
        autoStartedVersionRef.current = null;
        return;
      }
      if (autoStart) {
        if (autoStartedVersionRef.current !== update.version) {
          autoStartedVersionRef.current = update.version;
          void startUpdate(update);
        }
        return;
      }
      setPhase('prompt');
      setProgress({
        percent: 8,
        message: `Descargando pMusic v${update.version}…`,
      });
      setErrorMsg('');
    }, [update, autoStart]);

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
        className="pm-modal-pop relative z-10 max-h-[90dvh] w-full max-w-[440px] overflow-y-auto rounded-t-[24px] bg-[var(--pm-bg-surface)] px-6 pt-6 pb-[max(1.75rem,calc(1.25rem+var(--pm-safe-bottom,env(safe-area-inset-bottom))))] shadow-[0_28px_80px_rgba(0,0,0,0.88)] sm:rounded-[22px] sm:p-6 pm-no-scrollbar pm-text-primary"
      >
        {phase === 'prompt' && (
          <div data-testid="update-prompt-modal" className="pm-heading-swap space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded-full bg-[var(--pm-bg-input)] px-3 py-1.5 text-[11px] font-bold tracking-wide pm-text-primary">
                <PMusicLogo variant="mark" size={14} />
                <span>v{APP_VERSION}</span>
                <span className="pm-text-tertiary">→</span>
                <span className="text-[var(--pm-liner-heading-accent)]">
                  v{update.version}
                </span>
              </div>
              <button
                type="button"
                aria-label="Cerrar aviso de actualización"
                onClick={onDismiss}
                className="pm-compact-btn pm-pressable flex h-7 w-7 shrink-0 items-center justify-center rounded-full pm-text-tertiary transition hover:bg-[var(--pm-bg-hover)] hover:pm-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] pm-text-tertiary">
                <Sparkles className="h-3.5 w-3.5 text-[var(--pm-liner-heading-accent)]" />
                <span>Nueva versión lista</span>
              </div>
              <h2 className="text-[20px] font-black leading-[1.15] tracking-tight pm-text-primary">
                ¿Hay una actualización disponible, quieres actualizar?
              </h2>
              <p className="text-[13px] leading-relaxed pm-text-secondary">
                La versión <span className="font-bold pm-text-primary">pMusic v{update.version}</span>{' '}
                ya está disponible con mejoras visuales, animaciones y correcciones.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                data-testid="update-dismiss-btn"
                onClick={onDismiss}
                className="pm-pressable rounded-[12px] bg-[var(--pm-bg-input)] py-2.5 text-sm font-bold pm-text-primary transition hover:bg-[var(--pm-bg-hover)]"
              >
                Ahora no
              </button>
              <button
                type="button"
                data-testid="update-confirm-btn"
                onClick={() => void startUpdate(update)}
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
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[var(--pm-bg-input)]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[14px] opacity-40 blur-md"
                  style={{ background: 'var(--pm-liner-heading-accent)' }}
                />
                <PMusicLogo variant="mark" size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-[19px] font-black leading-tight pm-text-primary">
                  Actualizando pMusic…
                </h2>
                <p className="mt-0.5 truncate text-xs font-medium pm-text-secondary">
                  Instalando versión v{update.version}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 rounded-[14px] bg-[var(--pm-bg-input)] p-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold pm-text-primary">{progress.message}</span>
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
                className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--pm-bg-hover)]"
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

            <p className="text-center text-[11.5px] font-medium pm-text-tertiary">
              No cierres pMusic hasta que finalice la actualización.
            </p>
          </div>
        )}

        {phase === 'error' && (
          <div data-testid="update-error-view" className="pm-heading-swap space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-[18px] font-black pm-text-primary">
                No se pudo actualizar ahora
              </h2>
              <p className="text-xs leading-relaxed pm-text-secondary">{errorMsg}</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onDismiss}
                className="pm-pressable rounded-[12px] bg-[var(--pm-bg-input)] py-2.5 text-sm font-bold pm-text-primary transition hover:bg-[var(--pm-bg-hover)]"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => void startUpdate(update)}
                className="pm-accent-pill pm-pressable rounded-[12px] py-2.5 text-sm font-bold"
              >
                Reintentar
              </button>
            </div>
            {(update.exeUrl || update.apkUrl) && (
              <button
                type="button"
                data-testid="update-manual-download-btn"
                onClick={() => {
                  const target =
                    update.exeUrl ||
                    update.apkUrl ||
                    'https://github.com/pabloburgos/pMusic/releases/latest';
                  void openExternalUrl(target);
                }}
                className="pm-pressable inline-flex w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--pm-bg-input)] py-2 text-xs font-semibold pm-text-secondary transition hover:bg-[var(--pm-bg-hover)] hover:pm-text-primary"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Descargar manualmente</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
});
UpdateModal.displayName = 'UpdateModal';
