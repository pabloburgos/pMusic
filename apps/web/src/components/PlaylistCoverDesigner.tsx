import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  Check,
  Droplets,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Shuffle,
  Sliders,
  Sparkles,
  Type,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  COVER_DESIGN_FONTS,
  COVER_EDITORIAL_PRESETS,
  COVER_FRAME_STYLE_OPTIONS,
  COVER_LIGHT_LEAK_OPTIONS,
  COVER_PHOTO_FILTERS,
  COVER_PRESET_CATEGORIES,
  buildDesignedPlaylistCoverDataUrl,
  normalizeFontId,
  randomizePlaylistCoverLettering,
  type CoverDesignTextAlign,
  type CoverEditorialTemplateId,
  type CoverPresetCategory,
  type PlaylistCoverDesignConfig,
} from '../utils/playlist-cover-designer.ts';
import { PMusicSwitch } from './PMusicSwitch.tsx';
import { compressImageFileToDataUrl } from '../utils/playlist-artwork.ts';

export type CoverDesignerTabMode = 'quick' | 'pro';
export type CoverProSubTab = 'photos' | 'text' | 'effects' | 'color';

interface PlaylistCoverDesignerProps {
  config: PlaylistCoverDesignConfig;
  onChange: (
    updater:
      | PlaylistCoverDesignConfig
      | ((prev: PlaylistCoverDesignConfig) => PlaylistCoverDesignConfig)
  ) => void;
  tabMode: CoverDesignerTabMode;
  onTabModeChange: (next: CoverDesignerTabMode) => void;
  availablePhotos: string[];
  onAddPhoto: (dataUrl: string) => void;
  onShufflePhotos?: () => void;
  shufflingPhotos?: boolean;
  /** Optional legacy callback kept so standalone mounts work without props */
  onSave?: () => void;
}

const TEXT_ALIGN_OPTIONS: ReadonlyArray<{ id: CoverDesignTextAlign; label: string }> = [
  { id: 'top-left', label: 'Arriba' },
  { id: 'center', label: 'Centro' },
  { id: 'bottom-left', label: 'Abajo' },
];

const CURATED_TEXT_SWATCHES = ['#FFFFFF', '#FEFCE8', '#38BDF8', '#FBBF24', '#FB7185', '#34D399', '#141210'];
const CURATED_TINT_SWATCHES = ['#1D4ED8', '#9F1239', '#047857', '#B45309', '#6D28D9', '#9A3412'];

export const PlaylistCoverDesigner: React.FC<PlaylistCoverDesignerProps> = ({
  config,
  onChange,
  tabMode,
  onTabModeChange,
  availablePhotos,
  onAddPhoto,
  onShufflePhotos,
  shufflingPhotos = false,
}) => {
  const customPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<CoverPresetCategory>('all');
  const [proTab, setProTab] = useState<CoverProSubTab>('photos');
  const deferredTitle = useDeferredValue(config.title);

  const activeFilterId = config.filterId ?? config.bgId ?? 'natural';
  const activeTemplateId = config.templateId ?? 'daily-mix-9';
  const activeNormFont = normalizeFontId(config.fontId);
  const activePhotos =
    config.photoDataUrls && config.photoDataUrls.length > 0
      ? config.photoDataUrls
      : availablePhotos;

  const visiblePresets = useMemo(
    () =>
      categoryFilter === 'all'
        ? COVER_EDITORIAL_PRESETS
        : COVER_EDITORIAL_PRESETS.filter((p) => p.category === categoryFilter),
    [categoryFilter]
  );

  const presetThumbnails = useMemo(() => {
    const samplePhotos = availablePhotos.slice(0, 9);
    return visiblePresets.map((preset) => {
      const filter =
        COVER_PHOTO_FILTERS.find((f) => f.id === preset.defaultFilterId) ??
        COVER_PHOTO_FILTERS[0]!;
      return {
        preset,
        preview: buildDesignedPlaylistCoverDataUrl({
          title: deferredTitle || 'Mi Playlist',
          templateId: preset.id,
          filterId: filter.id,
          bgId: filter.id,
          photoDataUrls: samplePhotos,
          tiltAngle: preset.defaultTilt,
          photoGap: preset.defaultGap,
          blurAmount: preset.defaultBlur,
          tintOpacity: preset.defaultTint,
          paintAmount: preset.defaultPaint,
          inkBleedAmount: preset.defaultInkBleed,
          grainEnabled: preset.defaultGrain,
          exposure: preset.defaultExposure ?? 0,
          contrast: preset.defaultContrast ?? 100,
          saturation: preset.defaultSaturation ?? 100,
          warmth: preset.defaultWarmth ?? 0,
          vignette: preset.defaultVignette ?? 22,
          bloomAmount: preset.defaultBloom ?? 0,
          lightLeak: preset.defaultLightLeak ?? 'none',
          frameStyle: preset.defaultFrameStyle ?? 'none',
          fontId: preset.defaultFontId,
          textAlign: preset.defaultAlign,
        }),
      };
    });
  }, [availablePhotos, deferredTitle, visiblePresets]);

  const applyPreset = (templateId: CoverEditorialTemplateId) => {
    const preset = COVER_EDITORIAL_PRESETS.find((p) => p.id === templateId);
    if (!preset) return;
    onChange((prev) => ({
      ...prev,
      templateId: preset.id,
      filterId: preset.defaultFilterId,
      bgId: preset.defaultFilterId,
      customColor1: undefined,
      customColor2: undefined,
      textColor: undefined,
      accentTextColor: undefined,
      fontId: preset.defaultFontId,
      textAlign: preset.defaultAlign,
      textX: undefined,
      textY: undefined,
      textRotation: 0,
      tiltAngle: preset.defaultTilt,
      photoGap: preset.defaultGap,
      blurAmount: preset.defaultBlur,
      tintOpacity: preset.defaultTint,
      paintAmount: preset.defaultPaint,
      inkBleedAmount: preset.defaultInkBleed,
      grainEnabled: preset.defaultGrain,
      exposure: preset.defaultExposure ?? 0,
      contrast: preset.defaultContrast ?? 100,
      saturation: preset.defaultSaturation ?? 100,
      warmth: preset.defaultWarmth ?? 0,
      vignette: preset.defaultVignette ?? 22,
      bloomAmount: preset.defaultBloom ?? 0,
      lightLeak: preset.defaultLightLeak ?? 'none',
      frameStyle: preset.defaultFrameStyle ?? 'none',
    }));
  };

  const handleUploadBgPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 480, 480);
      onAddPhoto(dataUrl);
      onChange((prev) => ({
        ...prev,
        photoDataUrls: [dataUrl, ...(prev.photoDataUrls ?? []).slice(0, 8)],
        selectedPhotoIndex: 0,
      }));
    } catch {
      // ignore invalid file
    }
  };

  const handleShuffleClick = () => {
    if (onShufflePhotos) {
      onShufflePhotos();
      return;
    }
    onChange((prev) => {
      const pool =
        prev.photoDataUrls && prev.photoDataUrls.length > 1
          ? prev.photoDataUrls
          : availablePhotos;
      if (pool.length <= 1) return prev;
      return {
        ...prev,
        photoDataUrls: [...pool.slice(1), pool[0]!],
        selectedPhotoIndex: 0,
      };
    });
  };

  return (
    <div data-testid="playlist-cover-designer" className="space-y-3.5">
      {/* Uncluttered Mode Bar (NO Logo switch) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-full bg-white/[0.06] p-1">
          <button
            type="button"
            data-testid="designer-mode-quick-btn"
            onClick={() => onTabModeChange('quick')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-bold transition-colors ${
              tabMode === 'quick'
                ? 'bg-white text-[#08080A]'
                : 'text-white/70 hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Modo rápido</span>
          </button>
          <button
            type="button"
            data-testid="designer-mode-pro-btn"
            onClick={() => onTabModeChange('pro')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-bold transition-colors ${
              tabMode === 'pro'
                ? 'bg-white text-[#08080A]'
                : 'text-white/70 hover:text-white'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>Editor Pro</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="cover-shuffle-photos-btn"
          disabled={shufflingPhotos}
          onClick={handleShuffleClick}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.075] px-3 py-1.5 text-[11px] font-semibold text-white/85 transition-colors hover:bg-white/[0.14] hover:text-white disabled:opacity-50"
        >
          <Shuffle className="h-3 w-3" />
          <span>{shufflingPhotos ? 'Mezclando…' : 'Mezclar fotos'}</span>
        </button>
      </div>

      {tabMode === 'quick' ? (
        <div className="space-y-3.5">
          {/* 1. Title + 1-Click Lettering Generator + 12 Fonts Strip */}
          <div className="space-y-2 rounded-[16px] bg-white/[0.04] p-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={32}
                value={config.title}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="Título en portada"
                data-testid="cover-title-input"
                className="min-w-0 flex-1 rounded-[10px] bg-white/[0.07] px-3 py-1.5 text-xs font-semibold text-white placeholder:text-white/40 focus:bg-white/[0.11] focus:outline-none"
              />
              <button
                type="button"
                data-testid="cover-generate-lettering-btn"
                onClick={() => onChange((prev) => randomizePlaylistCoverLettering(prev))}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#08080A] transition hover:bg-white/90"
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>Nueva letra</span>
              </button>
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-0.5 pm-no-scrollbar">
              {COVER_DESIGN_FONTS.map((f) => {
                const active = activeNormFont === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`cover-quick-font-${f.id}`}
                    onClick={() => onChange((prev) => ({ ...prev, fontId: f.id }))}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-white text-[#08080A]'
                        : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. 20 Presets Categorized Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 flex-nowrap gap-1 overflow-x-auto pb-0.5 pm-no-scrollbar sm:flex-wrap sm:overflow-visible">
                {COVER_PRESET_CATEGORIES.map((cat) => {
                  const active = categoryFilter === cat.id;
                  const count =
                    cat.id === 'all'
                      ? COVER_EDITORIAL_PRESETS.length
                      : COVER_EDITORIAL_PRESETS.filter((p) => p.category === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      data-testid={`cover-category-${cat.id}`}
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-bold transition-all active:scale-[0.97] ${
                        active
                          ? 'bg-white text-[#08080A]'
                          : 'bg-white/[0.055] text-white/65 hover:bg-white/[0.11] hover:text-white'
                      }`}
                    >
                      {cat.label} ({count})
                    </button>
                  );
                })}
              </div>
              <span className="shrink-0 text-[10.5px] text-white/45">
                {availablePhotos.length} fotos
              </span>
            </div>

            <div className="grid max-h-[296px] grid-cols-2 gap-2.5 overflow-y-auto p-1.5 pm-no-scrollbar sm:grid-cols-4">
              {presetThumbnails.map(({ preset, preview }) => {
                const active = activeTemplateId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`cover-preset-${preset.id}`}
                    onClick={() => applyPreset(preset.id)}
                    title={preset.description}
                    className={`group relative flex flex-col overflow-hidden rounded-[14px] p-1.5 text-left transition-all active:scale-[0.97] ${
                      active
                        ? 'bg-white/[0.14] ring-2 ring-inset ring-white'
                        : 'bg-white/[0.04] hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-[10px] shadow-md">
                      <img
                        src={preview}
                        alt={preset.label}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[#08080A] shadow"
                        >
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      )}
                    </div>
                    <span className="mt-1.5 truncate px-0.5 text-[11px] font-bold text-white">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Photographic Color-Grading Strip */}
          <div className="space-y-1.5">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/50">
              Revelado de color
            </span>
            <div className="flex flex-wrap gap-1.5">
              {COVER_PHOTO_FILTERS.map((filter) => {
                const active = activeFilterId === filter.id && !config.customColor1;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    data-testid={`cover-filter-${filter.id}`}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        filterId: filter.id,
                        bgId: filter.id,
                        customColor1: undefined,
                        customColor2: undefined,
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-all ${
                      active
                        ? 'bg-white text-[#08080A]'
                        : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{
                        background: `linear-gradient(135deg, ${filter.c1}, ${filter.c2})`,
                      }}
                    />
                    <span>{filter.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3" data-testid="cover-pro-editor">
          {/* Organized 4-Tab Bar for Pro Mode */}
          <div
            data-testid="cover-pro-subtabs"
            className="grid grid-cols-4 gap-1 rounded-[14px] bg-white/[0.045] p-1"
          >
            {(
              [
                { id: 'photos', label: 'Fotos', icon: ImageIcon },
                { id: 'text', label: 'Texto', icon: Type },
                { id: 'effects', label: 'Efectos', icon: Droplets },
                { id: 'color', label: 'Color', icon: Palette },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = proTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`cover-pro-tab-${tab.id}`}
                  onClick={() => setProTab(tab.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-[11.5px] font-bold transition-colors ${
                    active
                      ? 'bg-white text-[#08080A]'
                      : 'text-white/65 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {proTab === 'photos' && (
            <div className="space-y-3">
              <div className="space-y-2.5 rounded-[16px] bg-white/[0.04] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                    Portadas de la playlist
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleShuffleClick}
                      className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-white/85 hover:bg-white/[0.14]"
                    >
                      <Shuffle className="h-3 w-3" />
                      <span>Mezclar</span>
                    </button>
                    <button
                      type="button"
                      data-testid="cover-upload-photo-btn"
                      onClick={() => customPhotoInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#08080A] hover:bg-white/90"
                    >
                      <Upload className="h-3 w-3" />
                      <span>Subir foto propia</span>
                    </button>
                  </div>
                </div>

                {activePhotos.length > 0 ? (
                  <div className="grid grid-cols-5 gap-2 sm:grid-cols-9">
                    {activePhotos.map((photo, idx) => {
                      const selected = (config.selectedPhotoIndex ?? 0) === idx;
                      return (
                        <button
                          key={`cover-photo-thumb-${idx}`}
                          type="button"
                          onClick={() =>
                            onChange((prev) => ({
                              ...prev,
                              selectedPhotoIndex: idx,
                            }))
                          }
                          title={selected ? 'Foto principal activa' : `Elegir foto #${idx + 1} como principal`}
                          className={`relative aspect-square overflow-hidden rounded-[9px] transition ${
                            selected
                              ? 'ring-2 ring-inset ring-white'
                              : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          <img src={photo} alt="" className="h-full w-full object-cover" />
                          {selected && (
                            <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[8.5px] font-extrabold text-white">
                              #1
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-white/45">
                    Esta playlist aún no tiene carátulas cargadas; sube una foto propia para comenzar.
                  </p>
                )}
              </div>

              {/* Clean preset selector inside Fotos tab */}
              <div className="space-y-2 rounded-[16px] bg-white/[0.04] p-3.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                  Estilo de composición (20 presets)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {COVER_EDITORIAL_PRESETS.map((preset) => {
                    const active = activeTemplateId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'bg-white text-[#08080A]'
                            : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12] hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {proTab === 'text' && (
            <div className="space-y-3">
              {/* Inputs + Generate Lettering */}
              <div className="space-y-2.5 rounded-[16px] bg-white/[0.04] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                    Contenido y estilo de letra
                  </span>
                  <button
                    type="button"
                    data-testid="cover-pro-generate-lettering-btn"
                    onClick={() => onChange((prev) => randomizePlaylistCoverLettering(prev))}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-extrabold text-[#08080A] hover:bg-white/90"
                  >
                    <Wand2 className="h-3 w-3" />
                    <span>Generar letra</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    maxLength={32}
                    value={config.title}
                    onChange={(e) =>
                      onChange((prev) => ({ ...prev, title: e.target.value }))
                    }
                    placeholder="Título principal"
                    className="w-full rounded-[10px] bg-white/[0.065] px-3 py-1.5 text-xs font-semibold text-white placeholder:text-white/35 focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={36}
                    value={config.subtitle ?? ''}
                    onChange={(e) =>
                      onChange((prev) => ({ ...prev, subtitle: e.target.value }))
                    }
                    placeholder="Subtítulo opcional (ej. Vol. 02)"
                    className="w-full rounded-[10px] bg-white/[0.065] px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none"
                  />
                </div>

                {/* 12 Expressive Lettering Cards */}
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                  {COVER_DESIGN_FONTS.map((f) => {
                    const active = activeNormFont === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        data-testid={`cover-pro-font-${f.id}`}
                        onClick={() => onChange((prev) => ({ ...prev, fontId: f.id }))}
                        className={`flex flex-col items-start rounded-[11px] px-2.5 py-2 text-left transition-colors ${
                          active
                            ? 'bg-white text-[#08080A]'
                            : 'bg-white/[0.06] text-white/80 hover:bg-white/[0.12] hover:text-white'
                        }`}
                      >
                        <span className="text-[11.5px] font-extrabold leading-tight">
                          {f.label}
                        </span>
                        <span
                          className={`text-[9.5px] ${
                            active ? 'text-black/65' : 'text-white/45'
                          }`}
                        >
                          {f.sampleStyle}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Geometry & Position */}
              <div className="space-y-2.5 rounded-[16px] bg-white/[0.04] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {TEXT_ALIGN_OPTIONS.map((opt) => {
                      const active =
                        config.textX === undefined &&
                        config.textY === undefined &&
                        (config.textAlign ?? 'center') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onChange((prev) => ({
                              ...prev,
                              textAlign: opt.id,
                              textX: undefined,
                              textY: undefined,
                            }))
                          }
                          className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-colors ${
                            active
                              ? 'bg-white text-[#08080A]'
                              : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                    {(config.textX !== undefined || config.textY !== undefined) && (
                      <button
                        type="button"
                        onClick={() =>
                          onChange((prev) => ({
                            ...prev,
                            textX: undefined,
                            textY: undefined,
                          }))
                        }
                        className="rounded-full bg-white/[0.1] px-2.5 py-0.5 text-[10.5px] font-semibold text-white hover:bg-white/[0.18]"
                      >
                        Centrar XY
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 text-[10.5px] text-white/70">
                    <div className="flex items-center gap-1">
                      {CURATED_TEXT_SWATCHES.slice(0, 5).map((sw) => (
                        <button
                          key={sw}
                          type="button"
                          onClick={() => onChange((prev) => ({ ...prev, textColor: sw }))}
                          className={`h-4 w-4 rounded-full border border-white/20 ${
                            config.textColor === sw ? 'ring-2 ring-inset ring-white scale-110' : ''
                          }`}
                          style={{ background: sw }}
                          aria-label={`Color de texto ${sw}`}
                        />
                      ))}
                      <input
                        type="color"
                        value={config.textColor ?? '#FFFFFF'}
                        onChange={(e) =>
                          onChange((prev) => ({ ...prev, textColor: e.target.value }))
                        }
                        title="Color de texto"
                        className="h-5 w-5 cursor-pointer rounded bg-transparent"
                      />
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1">
                      <span>Realce</span>
                      <input
                        type="color"
                        value={config.accentTextColor ?? '#FBBF24'}
                        onChange={(e) =>
                          onChange((prev) => ({
                            ...prev,
                            accentTextColor: e.target.value,
                          }))
                        }
                        className="h-5 w-5 cursor-pointer rounded bg-transparent"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-3">
                  <label className="flex flex-col gap-1 text-[10.5px] text-white/70">
                    <div className="flex justify-between">
                      <span>Tamaño</span>
                      <span className="tabular-nums text-white/55">
                        {Math.round((config.titleScale ?? 1) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.4}
                      step={0.05}
                      value={config.titleScale ?? 1}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          titleScale: Number(e.target.value),
                        }))
                      }
                      className="h-1 cursor-pointer accent-white"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[10.5px] text-white/70">
                    <div className="flex justify-between">
                      <span>Rotación</span>
                      <span className="tabular-nums text-white/55">
                        {config.textRotation ?? 0}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-20}
                      max={20}
                      step={1}
                      value={config.textRotation ?? 0}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          textRotation: Number(e.target.value),
                        }))
                      }
                      className="h-1 cursor-pointer accent-white"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-[10.5px] text-white/70">
                    <div className="flex justify-between">
                      <span>Espaciado</span>
                      <span className="tabular-nums text-white/55">
                        {config.letterSpacingDelta ?? 0}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-3}
                      max={10}
                      step={0.5}
                      value={config.letterSpacingDelta ?? 0}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          letterSpacingDelta: Number(e.target.value),
                        }))
                      }
                      className="h-1 cursor-pointer accent-white"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {proTab === 'effects' && (
            <div className="space-y-3.5 rounded-[16px] bg-white/[0.04] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                  Estudio fotográfico y atmósfera
                </span>
                <button
                  type="button"
                  data-testid="cover-reset-effects-btn"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      exposure: 0,
                      contrast: 100,
                      saturation: 100,
                      warmth: 0,
                      vignette: 22,
                      bloomAmount: 0,
                      lightLeak: 'none',
                      frameStyle: 'none',
                      blurAmount: 0,
                      paintAmount: 0,
                      inkBleedAmount: 0,
                      tintOpacity: 32,
                      tiltAngle: 0,
                      photoGap: 6,
                      grainEnabled: true,
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1 text-[10.5px] font-semibold text-white/75 hover:bg-white/[0.14] hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset efectos</span>
                </button>
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                  Luz y tono
                </span>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Exposición</span>
                    <input
                      type="range"
                      min={-35}
                      max={35}
                      step={1}
                      value={config.exposure ?? 0}
                      onChange={(e) =>
                        onChange((prev) => ({ ...prev, exposure: Number(e.target.value) }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {(config.exposure ?? 0) > 0 ? `+${config.exposure}` : (config.exposure ?? 0)}
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Contraste</span>
                    <input
                      type="range"
                      min={70}
                      max={150}
                      step={1}
                      value={config.contrast ?? 100}
                      onChange={(e) =>
                        onChange((prev) => ({ ...prev, contrast: Number(e.target.value) }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.contrast ?? 100}%
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Saturación</span>
                    <input
                      type="range"
                      min={0}
                      max={180}
                      step={2}
                      value={config.saturation ?? 100}
                      onChange={(e) =>
                        onChange((prev) => ({ ...prev, saturation: Number(e.target.value) }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.saturation ?? 100}%
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Calidez</span>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      step={1}
                      value={config.warmth ?? 0}
                      onChange={(e) =>
                        onChange((prev) => ({ ...prev, warmth: Number(e.target.value) }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {(config.warmth ?? 0) > 0 ? `+${config.warmth}` : (config.warmth ?? 0)}
                    </span>
                  </label>
                </div>
              </div>

              <div className="space-y-2 border-t border-white/[0.06] pt-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                  Óptica y textura
                </span>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Desenfoque Blur</span>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      step={1}
                      value={config.blurAmount ?? 0}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          blurAmount: Number(e.target.value),
                        }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.blurAmount ?? 0}
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Viñeta lente</span>
                    <input
                      type="range"
                      min={0}
                      max={90}
                      step={2}
                      value={config.vignette ?? 22}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          vignette: Number(e.target.value),
                        }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.vignette ?? 22}%
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Bloom película</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={config.bloomAmount ?? 0}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          bloomAmount: Number(e.target.value),
                        }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.bloomAmount ?? 0}%
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Pintura / Óleo</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={config.paintAmount ?? 0}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          paintAmount: Number(e.target.value),
                        }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.paintAmount ?? 0}%
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Ink Bleed</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={config.inkBleedAmount ?? 0}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          inkBleedAmount: Number(e.target.value),
                        }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.inkBleedAmount ?? 0}%
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Ángulo collage</span>
                    <input
                      type="range"
                      min={-16}
                      max={16}
                      step={1}
                      value={config.tiltAngle ?? 0}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          tiltAngle: Number(e.target.value),
                        }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.tiltAngle ?? 0}°
                    </span>
                  </label>
                </div>
              </div>

              <div className="space-y-2 border-t border-white/[0.06] pt-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-white/45">
                    Fuga de luz
                  </span>
                  {COVER_LIGHT_LEAK_OPTIONS.map((leak) => {
                    const active = (config.lightLeak ?? 'none') === leak.id;
                    return (
                      <button
                        key={leak.id}
                        type="button"
                        data-testid={`cover-leak-${leak.id}`}
                        onClick={() =>
                          onChange((prev) => ({ ...prev, lightLeak: leak.id }))
                        }
                        className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                          active
                            ? 'bg-white text-[#08080A]'
                            : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white'
                        }`}
                      >
                        {leak.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-white/45">
                    Marco
                  </span>
                  {COVER_FRAME_STYLE_OPTIONS.map((fr) => {
                    const active = (config.frameStyle ?? 'none') === fr.id;
                    return (
                      <button
                        key={fr.id}
                        type="button"
                        data-testid={`cover-frame-${fr.id}`}
                        onClick={() =>
                          onChange((prev) => ({ ...prev, frameStyle: fr.id }))
                        }
                        className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                          active
                            ? 'bg-white text-[#08080A]'
                            : 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12] hover:text-white'
                        }`}
                      >
                        {fr.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11.5px] text-white/80">
                <span>Grano película 35mm</span>
                <PMusicSwitch
                  checked={config.grainEnabled ?? true}
                  onChange={() =>
                    onChange((prev) => ({
                      ...prev,
                      grainEnabled: !(prev.grainEnabled ?? true),
                    }))
                  }
                  ariaLabel="Alternar grano cinematográfico 35mm"
                />
              </div>
            </div>
          )}

          {proTab === 'color' && (
            <div className="space-y-3 rounded-[16px] bg-white/[0.04] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                  Revelado fotográfico y tinte
                </span>
                <div className="flex items-center gap-1.5">
                  {CURATED_TINT_SWATCHES.map((sw) => (
                    <button
                      key={sw}
                      type="button"
                      onClick={() => onChange((prev) => ({ ...prev, customColor1: sw }))}
                      className={`h-4 w-4 rounded-full border border-white/20 ${
                        config.customColor1 === sw ? 'ring-2 ring-inset ring-white scale-110' : ''
                      }`}
                      style={{ background: sw }}
                      aria-label={`Tinte ${sw}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={config.customColor1 ?? '#111622'}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        customColor1: e.target.value,
                      }))
                    }
                    title="Tinte personalizado"
                    className="h-5 w-5 cursor-pointer rounded bg-transparent"
                  />
                  {config.customColor1 && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({ ...prev, customColor1: undefined }))
                      }
                      className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-white/75 hover:text-white"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {COVER_PHOTO_FILTERS.map((filter) => {
                  const active = activeFilterId === filter.id && !config.customColor1;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          filterId: filter.id,
                          bgId: filter.id,
                          customColor1: undefined,
                          customColor2: undefined,
                        }))
                      }
                      className={`flex items-center gap-2 rounded-[11px] px-3 py-2 text-left text-[11px] font-bold transition-all ${
                        active
                          ? 'bg-white text-[#08080A]'
                          : 'bg-white/[0.055] text-white/80 hover:bg-white/[0.11] hover:text-white'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full"
                        style={{
                          background: `linear-gradient(135deg, ${filter.c1}, ${filter.c2})`,
                        }}
                      />
                      <span className="truncate">{filter.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <input
        ref={customPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleUploadBgPhoto(e)}
      />
    </div>
  );
};
