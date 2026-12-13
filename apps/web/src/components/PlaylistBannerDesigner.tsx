import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Droplets,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Shuffle,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  COVER_FRAME_STYLE_OPTIONS,
  COVER_LIGHT_LEAK_OPTIONS,
  COVER_PHOTO_FILTERS,
} from '../utils/playlist-cover-designer.ts';
import {
  COVER_BANNER_PRESETS,
  buildDesignedPlaylistBannerDataUrl,
  type CoverBannerTemplateId,
  type PlaylistBannerDesignConfig,
} from '../utils/playlist-banner-designer.ts';
import { PMusicSwitch } from './PMusicSwitch.tsx';
import { compressImageFileToDataUrl } from '../utils/playlist-artwork.ts';

interface PlaylistBannerDesignerProps {
  config: PlaylistBannerDesignConfig;
  onChange: (
    updater:
      | PlaylistBannerDesignConfig
      | ((prev: PlaylistBannerDesignConfig) => PlaylistBannerDesignConfig)
  ) => void;
  availablePhotos: string[];
  onAddPhoto: (dataUrl: string) => void;
  onShufflePhotos?: () => void;
  shufflingPhotos?: boolean;
}

const CURATED_TINT_SWATCHES = ['#1D4ED8', '#9F1239', '#047857', '#B45309', '#6D28D9', '#9A3412'];

export const PlaylistBannerDesigner: React.FC<PlaylistBannerDesignerProps> = ({
  config,
  onChange,
  availablePhotos,
  onAddPhoto,
  onShufflePhotos,
  shufflingPhotos = false,
}) => {
  const [tabMode, setTabMode] = useState<'quick' | 'pro'>('quick');
  const [proTab, setProTab] = useState<'photos' | 'effects' | 'color'>('photos');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activePhotos =
    config.photoDataUrls && config.photoDataUrls.length > 0
      ? config.photoDataUrls
      : availablePhotos;

  const presetThumbnails = useMemo(() => {
    const sample = availablePhotos.slice(0, 6);
    return COVER_BANNER_PRESETS.map((preset) => ({
      preset,
      preview: buildDesignedPlaylistBannerDataUrl({
        templateId: preset.id,
        filterId: preset.defaultFilterId,
        photoDataUrls: sample,
        blurAmount: preset.defaultBlur,
        paintAmount: preset.defaultPaint,
        inkBleedAmount: preset.defaultInkBleed,
        tintOpacity: preset.defaultTint,
        grainEnabled: preset.defaultGrain,
        exposure: preset.defaultExposure ?? 0,
        contrast: preset.defaultContrast ?? 100,
        saturation: preset.defaultSaturation ?? 100,
        warmth: preset.defaultWarmth ?? 0,
        vignette: preset.defaultVignette ?? 28,
        bloomAmount: preset.defaultBloom ?? 0,
        lightLeak: preset.defaultLightLeak ?? 'none',
        frameStyle: preset.defaultFrameStyle ?? 'none',
      }),
    }));
  }, [availablePhotos]);

  const applyPreset = (templateId: CoverBannerTemplateId) => {
    const preset = COVER_BANNER_PRESETS.find((p) => p.id === templateId);
    if (!preset) return;
    onChange((prev) => ({
      ...prev,
      templateId: preset.id,
      filterId: preset.defaultFilterId,
      customColor1: undefined,
      focalX: 0.5,
      focalY: 0.5,
      blurAmount: preset.defaultBlur,
      paintAmount: preset.defaultPaint,
      inkBleedAmount: preset.defaultInkBleed,
      tintOpacity: preset.defaultTint,
      grainEnabled: preset.defaultGrain,
      exposure: preset.defaultExposure ?? 0,
      contrast: preset.defaultContrast ?? 100,
      saturation: preset.defaultSaturation ?? 100,
      warmth: preset.defaultWarmth ?? 0,
      vignette: preset.defaultVignette ?? 28,
      bloomAmount: preset.defaultBloom ?? 0,
      lightLeak: preset.defaultLightLeak ?? 'none',
      frameStyle: preset.defaultFrameStyle ?? 'none',
    }));
  };

  const handleUploadBannerPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 960, 480);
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
    <div data-testid="playlist-banner-designer" className="space-y-3.5">
      {/* Mode Switcher + Photo Shuffle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-full bg-white/[0.06] p-1">
          <button
            type="button"
            data-testid="banner-mode-quick-btn"
            onClick={() => setTabMode('quick')}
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
            data-testid="banner-mode-pro-btn"
            onClick={() => setTabMode('pro')}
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
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/50">
                12 estilos panorámicos con tus fotos
              </span>
              <span className="text-[10.5px] text-white/45">
                {availablePhotos.length} fotos
              </span>
            </div>
            <div className="grid max-h-[296px] grid-cols-1 gap-2.5 overflow-y-auto p-1.5 pm-no-scrollbar sm:grid-cols-2 lg:grid-cols-3">
              {presetThumbnails.map(({ preset, preview }) => {
                const active = config.templateId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`banner-preset-${preset.id}`}
                    onClick={() => applyPreset(preset.id)}
                    title={preset.description}
                    className={`group relative flex flex-col overflow-hidden rounded-[14px] p-1.5 text-left transition-all active:scale-[0.98] ${
                      active
                        ? 'bg-white/[0.14] ring-2 ring-inset ring-white'
                        : 'bg-white/[0.04] hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="relative aspect-[3/1] w-full overflow-hidden rounded-[10px] shadow-md">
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

          <div className="space-y-1.5">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/50">
              Revelado del banner
            </span>
            <div className="flex flex-wrap gap-1.5">
              {COVER_PHOTO_FILTERS.map((filter) => {
                const active = config.filterId === filter.id && !config.customColor1;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        filterId: filter.id,
                        customColor1: undefined,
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
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-1 rounded-[14px] bg-white/[0.045] p-1">
            {(
              [
                { id: 'photos', label: 'Fotos', icon: ImageIcon },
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
            <div className="space-y-2.5 rounded-[16px] bg-white/[0.04] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                  Foto protagonista del banner
                </span>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-[#08080A] hover:bg-white/90"
                >
                  <Upload className="h-3 w-3" />
                  <span>Subir foto</span>
                </button>
              </div>
              {activePhotos.length > 0 && (
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-9">
                  {activePhotos.map((photo, idx) => {
                    const selected = (config.selectedPhotoIndex ?? 0) === idx;
                    return (
                      <button
                        key={`bn-photo-${idx}`}
                        type="button"
                        onClick={() =>
                          onChange((prev) => ({
                            ...prev,
                            selectedPhotoIndex: idx,
                          }))
                        }
                        className={`relative aspect-square overflow-hidden rounded-[9px] transition ${
                          selected ? 'ring-2 ring-inset ring-white' : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        <img src={photo} alt="" className="h-full w-full object-cover" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {proTab === 'effects' && (
            <div className="space-y-3.5 rounded-[16px] bg-white/[0.04] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                  Estudio fotográfico panorámico
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      focalX: 0.5,
                      focalY: 0.5,
                      exposure: 0,
                      contrast: 100,
                      saturation: 100,
                      warmth: 0,
                      vignette: 28,
                      bloomAmount: 0,
                      lightLeak: 'none',
                      frameStyle: 'none',
                      blurAmount: 14,
                      paintAmount: 0,
                      inkBleedAmount: 0,
                      tintOpacity: 34,
                      grainEnabled: true,
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2.5 py-1 text-[10.5px] font-semibold text-white/75 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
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
                      max={28}
                      step={1}
                      value={config.blurAmount ?? 16}
                      onChange={(e) =>
                        onChange((prev) => ({ ...prev, blurAmount: Number(e.target.value) }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.blurAmount ?? 16}
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px] text-white/75">
                    <span className="w-28 shrink-0">Viñeta lente</span>
                    <input
                      type="range"
                      min={0}
                      max={90}
                      step={2}
                      value={config.vignette ?? 28}
                      onChange={(e) =>
                        onChange((prev) => ({ ...prev, vignette: Number(e.target.value) }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.vignette ?? 28}%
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
                        onChange((prev) => ({ ...prev, bloomAmount: Number(e.target.value) }))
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
                        onChange((prev) => ({ ...prev, paintAmount: Number(e.target.value) }))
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
                    <span className="w-28 shrink-0">Oscurecido</span>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      step={1}
                      value={config.tintOpacity ?? 34}
                      onChange={(e) =>
                        onChange((prev) => ({ ...prev, tintOpacity: Number(e.target.value) }))
                      }
                      className="h-1 flex-1 cursor-pointer accent-white"
                    />
                    <span className="w-9 text-right tabular-nums text-white/55">
                      {config.tintOpacity ?? 34}%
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
                        data-testid={`banner-leak-${leak.id}`}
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
                        data-testid={`banner-frame-${fr.id}`}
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
                  ariaLabel="Alternar grano cinematográfico del banner"
                />
              </div>
            </div>
          )}

          {proTab === 'color' && (
            <div className="space-y-3 rounded-[16px] bg-white/[0.04] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                  Color y tinte del banner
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
                    />
                  ))}
                  <input
                    type="color"
                    value={config.customColor1 ?? '#111622'}
                    onChange={(e) =>
                      onChange((prev) => ({ ...prev, customColor1: e.target.value }))
                    }
                    className="h-5 w-5 cursor-pointer rounded bg-transparent"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {COVER_PHOTO_FILTERS.map((filter) => {
                  const active = config.filterId === filter.id && !config.customColor1;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          filterId: filter.id,
                          customColor1: undefined,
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
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleUploadBannerPhoto(e)}
      />
    </div>
  );
};
