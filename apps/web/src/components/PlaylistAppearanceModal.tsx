import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Shuffle,
  Upload,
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
  COVER_DESIGN_BACKGROUNDS,
  buildDesignedPlaylistCoverDataUrl,
  prefetchPlaylistCoverDataUrls,
  randomizePlaylistCoverDesign,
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
    bgId: COVER_DESIGN_BACKGROUNDS[0]!.id,
    tiltAngle: -6,
    photoGap: 6,
    blurAmount: 0,
    tintOpacity: 38,
    grainEnabled: true,
    showPMusicMark: true,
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
    savedApp?.bannerUrl ??
    localPl?.bannerUrl ??
    (previewCoverSrc || trackThumb);
  const totalDurLabel = formatPlaylistDuration(
    activeTracks.reduce((acc, t) => acc + (t.durationSec || 0), 0)
  );
  const activeBgSpec =
    COVER_DESIGN_BACKGROUNDS.find((b) => b.id === designConfig.bgId) ??
    COVER_DESIGN_BACKGROUNDS[0]!;
  const glowColor = designConfig.customColor1 ?? activeBgSpec.c2;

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
        className="pm-hud-dark pm-modal-pop relative z-10 flex max-h-[calc(var(--pm-vvh,100dvh)-1.7rem)] w-full max-w-[900px] flex-col overflow-hidden rounded-[24px] bg-[#121216]/98 pm-text-primary shadow-[0_28px_84px_rgba(0,0,0,0.88)] sm:max-h-[90vh]"
      >
        {/* Top Modal Header (borderless pMusic style) */}
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold text-white sm:text-[17px]">
              Estudio de portada · «{activeName}»
            </h2>
            <p className="text-[11.5px] text-white/55">
              Diseña tu portada editorial pMusic o personaliza el banner panorámico
            </p>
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

        {/* 2-Column PC Studio Layout */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto px-5 pb-5 pm-no-scrollbar md:grid-cols-[288px_1fr] md:overflow-hidden">
          {/* LEFT COLUMN: Sticky Large Square Preview + Banner Preview + Quick Actions */}
          <div className="flex flex-col items-center gap-3.5 md:items-stretch">
            <div className="relative flex w-full flex-col items-center justify-center overflow-hidden rounded-[20px] bg-white/[0.035] p-4">
              {/* Soft dynamic aura behind cover */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute h-48 w-48 rounded-full opacity-40 blur-3xl transition-colors duration-300"
                style={{ background: glowColor }}
              />
              <div className="relative z-10 h-44 w-44 overflow-hidden rounded-[16px] shadow-[0_18px_42px_rgba(0,0,0,0.7)] sm:h-52 sm:w-52 md:h-[236px] md:w-[236px]">
                {coverMode === 'designer' ? (
                  <img
                    src={designedPreviewUrl}
                    alt="Vista previa de portada"
                    className="h-full w-full object-cover"
                  />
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
            </div>

            {/* Compact Live Banner Preview */}
            <div className="relative w-full overflow-hidden rounded-[16px] bg-[#0b0b10]">
              {bannerEnabled && currentBanner && (
                <>
                  <img
                    src={currentBanner}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(10,10,14,0.20) 0%, rgba(10,10,14,0.88) 100%)',
                    }}
                  />
                </>
              )}
              <div className="relative z-10 flex items-center justify-between gap-2 px-3.5 py-3">
                <div className="min-w-0">
                  <div className="text-[9.5px] font-bold uppercase tracking-wider text-white/65">
                    {activeTracks.length} pistas{totalDurLabel ? ` · ${totalDurLabel}` : ''}
                  </div>
                  <div className="truncate text-sm font-extrabold text-white">
                    {designConfig.title || activeName}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-bold text-white/75">
                  {bannerEnabled ? 'Banner activo' : 'Clásico'}
                </span>
              </div>
            </div>

            {/* Primary Studio Buttons (Always visible on PC without scroll) */}
            <div className="w-full space-y-2">
              {coverMode === 'designer' && (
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
              )}

              <div className="grid grid-cols-2 gap-2">
                {coverMode === 'designer' && (
                  <button
                    type="button"
                    data-testid="designer-randomize-btn"
                    onClick={() =>
                      setDesignConfig((prev) =>
                        randomizePlaylistCoverDesign(prev.title, availablePhotos)
                      )
                    }
                    className="pm-pressable inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.08] py-2 text-[11.5px] font-semibold text-white transition hover:bg-white/[0.15]"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    <span>Aleatorio</span>
                  </button>
                )}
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
                  className={`pm-pressable inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.06] py-2 text-[11.5px] font-semibold text-white/75 transition hover:bg-white/[0.13] hover:text-white ${
                    coverMode === 'designer' ? '' : 'col-span-2'
                  }`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Por defecto</span>
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Controls Scroll Area */}
          <div className="min-w-0 flex-1 space-y-3.5 md:overflow-y-auto md:pr-1 pm-no-scrollbar">
            {/* Compact Top Row: Rename (if local) + Banner Toggle + Studio Tab */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {kind === 'local' ? (
                <div className="flex items-center gap-1.5 rounded-[14px] bg-white/[0.045] p-1.5 pl-3">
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
                      showToast('Nombre actualizado');
                    }}
                    className="shrink-0 rounded-full bg-white px-3 py-1 text-[11px] font-extrabold text-[#070709] hover:bg-white/90"
                  >
                    Renombrar
                  </button>
                </div>
              ) : (
                <div className="flex items-center rounded-[14px] bg-white/[0.045] px-3.5 py-2 text-xs font-semibold text-white/75">
                  Playlist compartida
                </div>
              )}

              <div className="flex items-center justify-between gap-2 rounded-[14px] bg-white/[0.045] px-3.5 py-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-white">
                    Banner estilo artista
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

            {/* Studio / Upload Section Tabs */}
            <div className="flex items-center justify-between gap-2 rounded-[16px] bg-white/[0.04] p-1.5">
              <button
                type="button"
                data-testid="cover-mode-designer-btn"
                onClick={() => setCoverMode('designer')}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-[12px] py-2 text-xs font-bold transition-colors ${
                  coverMode === 'designer'
                    ? 'bg-white text-[#08080A]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                <span>Estudio de portada</span>
              </button>
              <button
                type="button"
                data-testid="cover-mode-upload-btn"
                onClick={() => setCoverMode('upload')}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-[12px] py-2 text-xs font-bold transition-colors ${
                  coverMode === 'upload'
                    ? 'bg-white text-[#08080A]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Imagen y Banner</span>
              </button>
            </div>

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
              <div className="space-y-3">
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
