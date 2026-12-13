import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Shuffle,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { PMusicSwitch } from './PMusicSwitch.tsx';
import { PlaylistCoverArt } from './PlaylistCoverArt.tsx';
import {
  PlaylistCoverDesigner,
  type CoverDesignerTabMode,
} from './PlaylistCoverDesigner.tsx';
import {
  COVER_PHOTO_FILTERS,
  buildDesignedPlaylistCoverDataUrl,
  prefetchPlaylistCoverDataUrls,
  randomizePlaylistCoverDesign,
  randomizePlaylistCoverLettering,
  type PlaylistCoverDesignConfig,
} from '../utils/playlist-cover-designer.ts';
import {
  compressImageFileToDataUrl,
  formatPlaylistDuration,
  resolvePlaylistCoverInfo,
} from '../utils/playlist-artwork.ts';

export const PlaylistAppearanceModal: React.FC = React.memo(() => {
  const open = usePMusicStore((s) => Boolean(s.playlistAppearanceModal));
  if (!open) return null;
  return <PlaylistAppearanceModalInner />;
});
PlaylistAppearanceModal.displayName = 'PlaylistAppearanceModal';

function clampNorm(v: number): number {
  return Math.max(0.14, Math.min(0.86, v));
}

function magneticSnap(v: number): { value: number; snapped: boolean } {
  if (Math.abs(v - 0.5) <= 0.03) return { value: 0.5, snapped: true };
  return { value: Number(v.toFixed(3)), snapped: false };
}

const PlaylistAppearanceModalInner: React.FC = () => {
  const {
    playlistAppearanceModal,
    playlists,
    sharedPlaylists,
    playlistAppearances,
    closePlaylistAppearanceModal,
    updatePlaylistAppearance,
    renamePlaylist,
    showToast,
  } = usePMusicStore();

  const [nameInput, setNameInput] = useState('');
  const [coverUrlInput, setCoverUrlInput] = useState('');
  const [bannerUrlInput, setBannerUrlInput] = useState('');
  const [coverMode, setCoverMode] = useState<'designer' | 'upload'>('designer');
  const [designerTab, setDesignerTab] = useState<CoverDesignerTabMode>('quick');
  const [availablePhotos, setAvailablePhotos] = useState<string[]>([]);
  const [photoShuffleSeed, setPhotoShuffleSeed] = useState(0);
  const [shufflingPhotos, setShufflingPhotos] = useState(false);
  const [savingCover, setSavingCover] = useState(false);

  const [draggingText, setDraggingText] = useState(false);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({
    x: false,
    y: false,
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const coverFileRef = useRef<HTMLInputElement | null>(null);
  const bannerFileRef = useRef<HTMLInputElement | null>(null);

  const localPl =
    playlistAppearanceModal?.kind === 'local'
      ? playlists.find((p) => p.id === playlistAppearanceModal.playlistId)
      : undefined;
  const sharedPl =
    playlistAppearanceModal?.kind === 'shared'
      ? sharedPlaylists.find((p) => p.id === playlistAppearanceModal.playlistId)
      : undefined;

  const activeName = localPl?.name ?? sharedPl?.name ?? '';
  const activeId = playlistAppearanceModal?.playlistId ?? '';
  const savedApp = activeId ? playlistAppearances[activeId] : undefined;
  const activeTracks = localPl?.tracks ?? sharedPl?.tracks ?? [];
  const activeSeed = savedApp?.coverStyleSeed ?? localPl?.coverStyleSeed ?? 0;
  const bannerEnabled = savedApp?.bannerEnabled ?? localPl?.bannerEnabled ?? true;

  const [designConfig, setDesignConfig] = useState<PlaylistCoverDesignConfig>(() => ({
    title: activeName.trim() || 'Mi Playlist',
    subtitle: '',
    templateId: 'daily-mix-9',
    filterId: 'natural',
    bgId: COVER_PHOTO_FILTERS[0]!.id,
    tiltAngle: -6,
    photoGap: 6,
    blurAmount: 0,
    tintOpacity: 38,
    paintAmount: 0,
    inkBleedAmount: 0,
    grainEnabled: true,
    fontId: 'bubble3d',
    textAlign: 'center',
    titleScale: 1,
  }));

  useEffect(() => {
    if (!playlistAppearanceModal) return;
    setNameInput(activeName);
    const curCover = savedApp?.coverUrl ?? localPl?.coverUrl ?? sharedPl?.coverUrl ?? '';
    const curBanner = savedApp?.bannerUrl ?? localPl?.bannerUrl ?? '';
    setCoverUrlInput(curCover.startsWith('data:') ? '' : curCover);
    setBannerUrlInput(curBanner.startsWith('data:') ? '' : curBanner);
    setDesignConfig((prev) => ({
      ...prev,
      title: activeName.trim() || 'Mi Playlist',
    }));

    let cancelled = false;
    void prefetchPlaylistCoverDataUrls(activeTracks, 9, photoShuffleSeed).then((dataUrls) => {
      if (cancelled) return;
      setAvailablePhotos(dataUrls);
      if (dataUrls.length > 0) {
        setDesignConfig((prev) => ({
          ...prev,
          photoDataUrls: dataUrls,
        }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [playlistAppearanceModal?.playlistId, playlistAppearanceModal?.kind]);

  const handleShufflePhotos = async () => {
    if (shufflingPhotos) return;
    const nextSeed = photoShuffleSeed + 1;
    setPhotoShuffleSeed(nextSeed);
    setShufflingPhotos(true);
    try {
      const dataUrls = await prefetchPlaylistCoverDataUrls(activeTracks, 9, nextSeed);
      if (dataUrls.length > 0) {
        setAvailablePhotos(dataUrls);
        setDesignConfig((prev) => ({
          ...prev,
          photoDataUrls: dataUrls,
          selectedPhotoIndex: 0,
        }));
      } else {
        setAvailablePhotos((prev) =>
          prev.length > 1 ? [...prev.slice(1), prev[0]!] : prev
        );
      }
    } finally {
      setShufflingPhotos(false);
    }
  };

  const designedPreviewUrl = useMemo(
    () =>
      buildDesignedPlaylistCoverDataUrl({
        ...designConfig,
        photoDataUrls:
          designConfig.photoDataUrls && designConfig.photoDataUrls.length > 0
            ? designConfig.photoDataUrls
            : availablePhotos,
      }),
    [availablePhotos, designConfig]
  );

  if (!playlistAppearanceModal || (!localPl && !sharedPl) || typeof document === 'undefined') {
    return null;
  }

  const kind = playlistAppearanceModal.kind;
  const trackThumb = activeTracks[0]?.thumbnailHighUrl ?? activeTracks[0]?.thumbnailUrl ?? '';
  const coverInfo = resolvePlaylistCoverInfo(
    {
      id: activeId,
      name: activeName,
      coverUrl: localPl?.coverUrl ?? sharedPl?.coverUrl,
      collageUrls: localPl?.collageUrls,
      coverStyleSeed: activeSeed,
      tracks: activeTracks,
    },
    savedApp
  );

  const previewCoverSrc = coverMode === 'designer' ? designedPreviewUrl : coverInfo.url;
  const currentBanner =
    savedApp?.bannerUrl ?? localPl?.bannerUrl ?? (previewCoverSrc || trackThumb);
  const totalDurLabel = formatPlaylistDuration(
    activeTracks.reduce((acc, t) => acc + (t.durationSec || 0), 0)
  );
  const activeBgSpec =
    COVER_PHOTO_FILTERS.find((b) => b.id === (designConfig.filterId || designConfig.bgId)) ??
    COVER_PHOTO_FILTERS[0]!;
  const glowColor = designConfig.customColor1 ?? activeBgSpec.c2;

  const updateTextPositionFromPointer = (clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawX = clampNorm((clientX - rect.left) / rect.width);
    const rawY = clampNorm((clientY - rect.top) / rect.height);
    const sx = magneticSnap(rawX);
    const sy = magneticSnap(rawY);
    setSnapGuides({ x: sx.snapped, y: sy.snapped });
    setDesignConfig((prev) => ({
      ...prev,
      textX: sx.value,
      textY: sy.value,
    }));
  };

  const handleSaveDesignedCover = async () => {
    if (savingCover) return;
    setSavingCover(true);
    try {
      setCoverUrlInput('');
      await updatePlaylistAppearance(kind, activeId, {
        coverUrl: designedPreviewUrl,
        collageUrls: [],
      });
      showToast('Portada editorial guardada');
      closePlaylistAppearanceModal();
    } finally {
      setSavingCover(false);
    }
  };

  const handleUploadFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'cover' | 'banner'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl =
        target === 'cover'
          ? await compressImageFileToDataUrl(file, 512, 512)
          : await compressImageFileToDataUrl(file, 1400, 520);
      if (target === 'cover') {
        await updatePlaylistAppearance(kind, activeId, {
          coverUrl: dataUrl,
          collageUrls: [],
        });
        showToast('Portada actualizada');
      } else {
        await updatePlaylistAppearance(kind, activeId, {
          bannerUrl: dataUrl,
          bannerEnabled: true,
        });
        showToast('Banner actualizado');
      }
    } catch {
      showToast('No se pudo cargar la imagen');
    }
  };

  const hasCustomTextPos =
    designConfig.textX !== undefined || designConfig.textY !== undefined;

  return createPortal(
    <div className="fixed inset-0 z-[9998] flex items-start justify-center px-3 pt-[max(0.85rem,var(--pm-safe-top,env(safe-area-inset-top)))] pb-[calc(0.85rem+var(--pm-keyboard-inset,0px))] sm:items-center sm:p-5">
      <div
        aria-hidden="true"
        onClick={closePlaylistAppearanceModal}
        className="pm-spotlight-backdrop absolute inset-0 bg-black/78 backdrop-blur-md"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Personalizar playlist"
        data-testid="playlist-appearance-modal"
        className="pm-hud-dark pm-modal-pop relative z-10 flex max-h-[calc(var(--pm-vvh,100dvh)-1.7rem)] w-full max-w-[980px] flex-col overflow-hidden rounded-[24px] bg-[#121216]/98 pm-text-primary shadow-[0_28px_84px_rgba(0,0,0,0.88)] sm:max-h-[90vh]"
      >
        {/* Single Clean Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-extrabold text-white">
              Estudio de portada · «{activeName}»
            </h2>
            <p className="text-[11px] text-white/50">
              {activeTracks.length} pistas{totalDurLabel ? ` · ${totalDurLabel}` : ''} · Toca o arrastra sobre la portada
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full bg-white/[0.055] p-1">
              <button
                type="button"
                data-testid="cover-mode-designer-btn"
                onClick={() => setCoverMode('designer')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11.5px] font-bold transition-colors ${
                  coverMode === 'designer'
                    ? 'bg-white text-[#08080A]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                <span>Estudio</span>
              </button>
              <button
                type="button"
                data-testid="cover-mode-upload-btn"
                onClick={() => setCoverMode('upload')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11.5px] font-bold transition-colors ${
                  coverMode === 'upload'
                    ? 'bg-white text-[#08080A]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Banner y ajustes</span>
              </button>
            </div>

            <button
              type="button"
              aria-label="Cerrar personalización"
              onClick={closePlaylistAppearanceModal}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white/80 transition-colors hover:bg-white/[0.16] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 2-Column Organized PC Studio Layout */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 pm-no-scrollbar md:grid-cols-[336px_1fr] md:overflow-hidden">
          {/* LEFT STAGE: Large Interactive Cover Preview + Quick Actions */}
          <div className="flex flex-col items-center gap-3.5 md:items-stretch">
            <div className="relative flex w-full flex-col items-center justify-center overflow-hidden rounded-[22px] bg-white/[0.03] p-4">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute h-56 w-56 rounded-full opacity-40 blur-3xl transition-colors duration-300"
                style={{ background: glowColor }}
              />

              <div
                ref={stageRef}
                data-testid="cover-interactive-stage"
                onPointerDown={(e) => {
                  if (coverMode !== 'designer') return;
                  setDraggingText(true);
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  updateTextPositionFromPointer(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (!draggingText || coverMode !== 'designer') return;
                  updateTextPositionFromPointer(e.clientX, e.clientY);
                }}
                onPointerUp={() => {
                  setDraggingText(false);
                  setSnapGuides({ x: false, y: false });
                }}
                onPointerCancel={() => {
                  setDraggingText(false);
                  setSnapGuides({ x: false, y: false });
                }}
                className={`group relative z-10 h-52 w-52 overflow-hidden rounded-[18px] shadow-[0_20px_48px_rgba(0,0,0,0.75)] sm:h-60 sm:w-60 md:h-[286px] md:w-[286px] ${
                  coverMode === 'designer'
                    ? 'touch-none select-none cursor-grab active:cursor-grabbing'
                    : ''
                }`}
              >
                {coverMode === 'designer' ? (
                  <>
                    <img
                      src={designedPreviewUrl}
                      alt="Vista previa de portada"
                      draggable={false}
                      className="pointer-events-none h-full w-full object-cover"
                    />
                    {/* Magnetic Snap Guides during Drag */}
                    {draggingText && snapGuides.x && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/65 shadow-[0_0_6px_rgba(255,255,255,0.6)]"
                      />
                    )}
                    {draggingText && snapGuides.y && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/65 shadow-[0_0_6px_rgba(255,255,255,0.6)]"
                      />
                    )}
                    <div
                      className={`pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/70 px-2.5 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-sm transition-opacity ${
                        draggingText ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {draggingText
                        ? snapGuides.x && snapGuides.y
                          ? 'Centrado'
                          : `${Math.round((designConfig.textX ?? 0.5) * 100)}% · ${Math.round((designConfig.textY ?? 0.5) * 100)}%`
                        : 'Arrastra para mover el texto'}
                    </div>
                  </>
                ) : (
                  <PlaylistCoverArt
                    coverInfo={coverInfo}
                    title={activeName}
                    artistName={activeTracks[0]?.artists[0]?.name}
                    variant="card"
                    iconClassName="h-8 w-8"
                  />
                )}
              </div>

              {coverMode === 'designer' && hasCustomTextPos && (
                <button
                  type="button"
                  onClick={() =>
                    setDesignConfig((prev) => ({
                      ...prev,
                      textX: undefined,
                      textY: undefined,
                    }))
                  }
                  className="relative z-10 mt-2.5 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[10.5px] font-semibold text-white/80 hover:bg-white/[0.15] hover:text-white"
                >
                  Restablecer posición texto
                </button>
              )}
            </div>

            {/* Interactive Quick Actions + Primary Save */}
            <div className="w-full space-y-2">
              {coverMode === 'designer' ? (
                <>
                  <button
                    type="button"
                    disabled={savingCover}
                    data-testid="save-designed-cover-btn"
                    onClick={() => void handleSaveDesignedCover()}
                    className="pm-pressable flex w-full items-center justify-center gap-2 rounded-full bg-white py-2.5 text-xs font-extrabold text-[#070709] shadow-lg transition hover:bg-white/92 disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" strokeWidth={2.5} />
                    <span>{savingCover ? 'Guardando…' : 'Guardar portada'}</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleShufflePhotos()}
                      className="pm-pressable inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.075] py-2 text-[11px] font-semibold text-white/90 transition hover:bg-white/[0.14]"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      <span>Mezclar fotos</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDesignConfig((prev) => randomizePlaylistCoverLettering(prev))
                      }
                      className="pm-pressable inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.075] py-2 text-[11px] font-semibold text-white/90 transition hover:bg-white/[0.14]"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Nueva letra</span>
                    </button>
                    <button
                      type="button"
                      data-testid="designer-randomize-btn"
                      onClick={() =>
                        setDesignConfig((prev) =>
                          randomizePlaylistCoverDesign(prev.title, availablePhotos)
                        )
                      }
                      className="pm-pressable inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.075] py-2 text-[11px] font-semibold text-white/90 transition hover:bg-white/[0.14]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Sorpréndeme</span>
                    </button>
                    <button
                      type="button"
                      data-testid="reset-default-playlist-icon-btn"
                      onClick={async () => {
                        setCoverUrlInput('');
                        await updatePlaylistAppearance(kind, activeId, {
                          coverUrl: '',
                          collageUrls: [],
                        });
                        showToast('Icono por defecto restaurado');
                      }}
                      className="pm-pressable inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.06] py-2 text-[11px] font-semibold text-white/75 transition hover:bg-white/[0.13] hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Por defecto</span>
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  data-testid="reset-default-playlist-icon-btn"
                  onClick={async () => {
                    setCoverUrlInput('');
                    await updatePlaylistAppearance(kind, activeId, {
                      coverUrl: '',
                      collageUrls: [],
                    });
                    showToast('Icono por defecto restaurado');
                  }}
                  className="pm-pressable flex w-full items-center justify-center gap-1.5 rounded-full bg-white/[0.08] py-2.5 text-xs font-semibold text-white/80 transition hover:bg-white/[0.15] hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restaurar portada por defecto</span>
                </button>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Clean Controls Area */}
          <div className="min-w-0 flex-1 space-y-3.5 md:overflow-y-auto md:pr-1 pm-no-scrollbar">
            {coverMode === 'designer' ? (
              <PlaylistCoverDesigner
                config={designConfig}
                onChange={setDesignConfig}
                tabMode={designerTab}
                onTabModeChange={setDesignerTab}
                availablePhotos={availablePhotos}
                onAddPhoto={(url) =>
                  setAvailablePhotos((prev) => [url, ...prev.slice(0, 8)])
                }
                onShufflePhotos={() => void handleShufflePhotos()}
                shufflingPhotos={shufflingPhotos}
              />
            ) : (
              <div className="space-y-3.5">
                {/* Rename & Panoramic Artist Banner Preview + Switch */}
                {kind === 'local' && (
                  <div className="flex items-center gap-2 rounded-[16px] bg-white/[0.045] p-2.5 pl-4">
                    <input
                      type="text"
                      aria-label="Nombre de la playlist"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-white placeholder:text-white/40 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const trimmed = nameInput.trim();
                        if (!trimmed) return;
                        await renamePlaylist(activeId, trimmed);
                        setDesignConfig((prev) => ({ ...prev, title: trimmed }));
                        showToast('Nombre actualizado');
                      }}
                      className="rounded-full bg-white px-3.5 py-1.5 text-[11px] font-extrabold text-[#08080A] hover:bg-white/90"
                    >
                      Renombrar
                    </button>
                  </div>
                )}

                <div className="relative overflow-hidden rounded-[16px] bg-[#0b0b10]">
                  {bannerEnabled && currentBanner && (
                    <>
                      <img
                        src={currentBanner}
                        alt=""
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-xl"
                      />
                      <div
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(90deg, rgba(10,10,14,0.88) 0%, rgba(10,10,14,0.45) 55%, rgba(10,10,14,0.75) 100%)',
                        }}
                      />
                    </>
                  )}
                  <div className="relative z-10 flex items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">Banner estilo artista</div>
                      <div className="text-[11px] text-white/55">
                        Cabecera panorámica inmersiva en la vista de playlist
                      </div>
                    </div>
                    <PMusicSwitch
                      checked={bannerEnabled}
                      onChange={() =>
                        void updatePlaylistAppearance(kind, activeId, {
                          bannerEnabled: !bannerEnabled,
                        })
                      }
                      ariaLabel="Activar banner estilo artista"
                    />
                  </div>
                </div>

                {/* Square Cover Upload / URL */}
                <div className="space-y-2.5 rounded-[16px] bg-white/[0.045] p-4">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <Palette className="h-3.5 w-3.5 text-white/75" />
                      Portada cuadrada personalizada
                    </span>
                    <button
                      type="button"
                      onClick={() => coverFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[11.5px] font-extrabold text-[#070709] hover:bg-white/90"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Subir archivo</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      placeholder="O pega la URL de una imagen cuadrada..."
                      value={coverUrlInput}
                      onChange={(e) => setCoverUrlInput(e.target.value)}
                      className="flex-1 rounded-full bg-white/[0.07] px-3.5 py-2 text-xs text-white placeholder:text-white/40 focus:bg-white/[0.11] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const u = coverUrlInput.trim();
                        if (!u) return;
                        await updatePlaylistAppearance(kind, activeId, {
                          coverUrl: u,
                          collageUrls: [],
                        });
                        showToast('Portada aplicada');
                      }}
                      className="rounded-full bg-white/[0.14] px-3.5 py-2 text-xs font-bold text-white hover:bg-white/[0.22]"
                    >
                      Aplicar
                    </button>
                  </div>
                  <input
                    ref={coverFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleUploadFile(e, 'cover')}
                  />
                </div>

                {/* Panoramic Banner Upload / URL */}
                <div className="space-y-2.5 rounded-[16px] bg-white/[0.045] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <ImageIcon className="h-3.5 w-3.5 text-white/75" />
                      Banner panorámico
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => bannerFileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1.5 text-[11.5px] font-semibold text-white hover:bg-white/20"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Subir banner</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setBannerUrlInput('');
                          await updatePlaylistAppearance(kind, activeId, { bannerUrl: null });
                          showToast('Banner automático restaurado');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-[11.5px] font-semibold text-white/75 hover:bg-white/[0.16]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Automático</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      placeholder="O pega URL de imagen panorámica para banner..."
                      value={bannerUrlInput}
                      onChange={(e) => setBannerUrlInput(e.target.value)}
                      className="flex-1 rounded-full bg-white/[0.07] px-3.5 py-2 text-xs text-white placeholder:text-white/40 focus:bg-white/[0.11] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const u = bannerUrlInput.trim();
                        if (!u) return;
                        await updatePlaylistAppearance(kind, activeId, {
                          bannerUrl: u,
                          bannerEnabled: true,
                        });
                        showToast('Banner aplicado');
                      }}
                      className="rounded-full bg-white/[0.14] px-3.5 py-2 text-xs font-bold text-white hover:bg-white/[0.22]"
                    >
                      Aplicar
                    </button>
                  </div>
                  <input
                    ref={bannerFileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleUploadFile(e, 'banner')}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
