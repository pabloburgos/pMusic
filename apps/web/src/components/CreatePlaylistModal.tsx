import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Plus, X } from 'lucide-react';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { compressImageFileToDataUrl } from '../utils/playlist-artwork.ts';
import { triggerHaptic } from '../utils/haptics.ts';
import { PlaylistImportFlow } from './PlaylistImportFlow.tsx';

export const CreatePlaylistModal: React.FC = React.memo(() => {
  const open = usePMusicStore((s) => s.createPlaylistModalOpen);
  if (!open) return null;
  return <CreatePlaylistModalInner />;
});
CreatePlaylistModal.displayName = 'CreatePlaylistModal';

const CreatePlaylistModalInner: React.FC = () => {
  const {
    playlists,
    setCreatePlaylistModalOpen,
    createPlaylist,
    updatePlaylistAppearance,
    openLocalPlaylistDetail,
    showToast,
  } = usePMusicStore();

  const [mode, setMode] = useState<'scratch' | 'import'>('scratch');
  const [slideDir, setSlideDir] = useState<'none' | 'right' | 'left'>('none');
  const [name, setName] = useState('');
  const [showDescription, setShowDescription] = useState(false);
  const [description, setDescription] = useState('');
  const [customCoverUrl, setCustomCoverUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const switchMode = (nextMode: 'scratch' | 'import') => {
    if (nextMode === mode) return;
    setSlideDir(nextMode === 'import' ? 'right' : 'left');
    setMode(nextMode);
  };

  const close = () => {
    if (submitting) return;
    setCreatePlaylistModalOpen(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submitting]);

  const fallbackName = `Mi Playlist #${playlists.length + 1}`;

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 512, 512);
      setCustomCoverUrl(dataUrl);
      triggerHaptic('confirm');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar la imagen');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || mode !== 'scratch') return;
    setSubmitting(true);
    triggerHaptic('confirm');
    try {
      const finalName = name.trim() || fallbackName;
      const created = await createPlaylist(finalName, description.trim(), []);
      if (customCoverUrl) {
        await updatePlaylistAppearance('local', created.id, { coverUrl: customCoverUrl });
      }
      setCreatePlaylistModalOpen(false);
      openLocalPlaylistDetail(created.id);
      showToast(`Playlist «${created.name}» creada`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear la playlist');
      setSubmitting(false);
    }
  };

  if (typeof document === 'undefined') return null;

  const paneAnimClass =
    slideDir === 'right'
      ? 'pm-panel-slide-from-right'
      : slideDir === 'left'
        ? 'pm-panel-slide-from-left'
        : '';

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-start justify-center px-3 pt-[max(1rem,var(--pm-safe-top,env(safe-area-inset-top)))] pb-[calc(1rem+var(--pm-keyboard-inset,0px))] sm:items-center sm:p-4">
      <div
        aria-hidden="true"
        onClick={close}
        className="pm-spotlight-backdrop absolute inset-0 bg-black/78 backdrop-blur-md"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'scratch' ? 'Nueva playlist' : 'Importar playlist'}
        data-testid="create-playlist-modal"
        className={`pm-modal-pop relative z-10 flex max-h-[calc(var(--pm-vvh,100dvh)-2rem)] w-full flex-col overflow-y-auto rounded-[22px] bg-[var(--pm-bg-surface)] px-5 pt-5 pb-5 shadow-[0_24px_64px_rgba(0,0,0,0.85)] transition-[max-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:max-h-[88dvh] sm:rounded-[20px] sm:p-5 pm-text-primary ${
          mode === 'import' ? 'max-w-[540px]' : 'max-w-[440px]'
        } pm-no-scrollbar`}
      >
        <div className="flex items-start justify-between gap-3">
          <div
            key={`hdr-${mode}`}
            className={slideDir !== 'none' ? 'pm-heading-swap min-w-0' : 'min-w-0'}
          >
            <h2 className="text-[18px] font-black leading-tight pm-text-primary">
              {mode === 'scratch' ? 'Desde cero' : 'Importar'}
            </h2>
            <p className="mt-0.5 text-xs pm-text-secondary">
              {mode === 'scratch'
                ? 'Crear una lista de reproducción vacía'
                : 'Pega un enlace de Spotify, YouTube Music o archivo CSV — pMusic lo detectará solo'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar creación de playlist"
            onClick={close}
            className="pm-compact-btn pm-pressable flex h-7 w-7 shrink-0 items-center justify-center rounded-full pm-text-tertiary transition hover:bg-[var(--pm-bg-hover)] hover:pm-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Liner 2-tab switch with smooth GPU sliding indicator pill */}
        <div className="relative mt-4 grid grid-cols-2 rounded-[12px] bg-[var(--pm-bg-input)] p-1">
          <div
            aria-hidden="true"
            data-testid="create-playlist-tab-indicator"
            style={{
              transform:
                mode === 'import' ? 'translate3d(100%, 0, 0)' : 'translate3d(0%, 0, 0)',
            }}
            className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-[9px] bg-[var(--pm-bg-hover)] shadow-[0_4px_14px_rgba(0,0,0,0.22)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          />
          <button
            type="button"
            data-testid="create-playlist-tab-scratch"
            onClick={() => switchMode('scratch')}
            className={`relative z-10 rounded-[9px] py-2 text-xs font-bold transition-colors duration-200 ${
              mode === 'scratch' ? 'pm-text-primary' : 'pm-text-secondary hover:pm-text-primary'
            }`}
          >
            Desde cero
          </button>
          <button
            type="button"
            data-testid="create-playlist-tab-import"
            onClick={() => switchMode('import')}
            className={`relative z-10 rounded-[9px] py-2 text-xs font-bold transition-colors duration-200 ${
              mode === 'import' ? 'pm-text-primary' : 'pm-text-secondary hover:pm-text-primary'
            }`}
          >
            Importar
          </button>
        </div>

        {mode === 'scratch' ? (
          <form
            key="pane-scratch"
            data-testid="create-playlist-pane-scratch"
            onSubmit={(e) => void handleCreateSubmit(e)}
            className={`mt-4 space-y-3 ${paneAnimClass}`}
          >
            <div className="flex items-center gap-2 rounded-[12px] bg-[var(--pm-bg-input)] px-3.5 py-2.5 transition-colors focus-within:bg-[var(--pm-bg-hover)]">
              <input
                id="pm-create-playlist-name"
                data-testid="create-playlist-name-input"
                type="text"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nombre de la lista"
                maxLength={40}
                className="min-w-0 flex-1 bg-transparent text-sm font-medium pm-text-primary placeholder:pm-text-tertiary focus:outline-none"
              />
              <span className="tabular-nums shrink-0 text-[11px] font-medium pm-text-tertiary">
                {name.length}/40
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 px-0.5 text-xs font-medium pm-text-secondary">
              {!showDescription && (
                <button
                  type="button"
                  onClick={() => setShowDescription(true)}
                  className="pm-pressable inline-flex items-center gap-1 transition-colors hover:pm-text-primary"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Descripción (opcional)</span>
                </button>
              )}
              <button
                type="button"
                aria-label="Elegir portada de playlist"
                onClick={() => fileInputRef.current?.click()}
                className="pm-pressable inline-flex items-center gap-1 transition-colors hover:pm-text-primary"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{customCoverUrl ? 'Cambiar portada' : 'Portada (opcional)'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                aria-label="Archivo de portada"
                className="hidden"
                onChange={(e) => void handleCoverUpload(e)}
              />
            </div>

            {showDescription && (
              <input
                type="text"
                aria-label="Descripción opcional"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Añade una descripción opcional..."
                maxLength={140}
                className="pm-expand-reveal w-full rounded-[12px] bg-[var(--pm-bg-input)] px-3.5 py-2.5 text-xs pm-text-primary placeholder:pm-text-tertiary transition-colors focus:bg-[var(--pm-bg-hover)] focus:outline-none"
              />
            )}

            {customCoverUrl && (
              <div className="pm-expand-reveal flex items-center justify-between gap-2 rounded-[12px] bg-[var(--pm-bg-input)] p-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src={customCoverUrl}
                    alt=""
                    className="h-9 w-9 rounded-[8px] object-cover"
                  />
                  <span className="text-xs font-medium pm-text-primary">Portada lista</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomCoverUrl(null)}
                  className="rounded-full p-1 pm-text-tertiary transition-colors hover:pm-text-primary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={close}
                disabled={submitting}
                className="pm-pressable rounded-[12px] bg-[var(--pm-bg-input)] py-2.5 text-sm font-bold pm-text-primary transition hover:bg-[var(--pm-bg-hover)] disabled:opacity-45"
              >
                Cancelar
              </button>
              <button
                type="submit"
                data-testid="create-playlist-submit-btn"
                disabled={submitting}
                className="pm-accent-pill pm-pressable rounded-[12px] py-2.5 text-sm disabled:opacity-45"
              >
                {submitting ? 'Creando...' : 'Crear'}
              </button>
            </div>
          </form>
        ) : (
          <div
            key="pane-import"
            data-testid="create-playlist-pane-import"
            className={`mt-4 ${paneAnimClass}`}
          >
            <PlaylistImportFlow
              onClose={close}
              onImportStarted={() => setCreatePlaylistModalOpen(false)}
            />
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
