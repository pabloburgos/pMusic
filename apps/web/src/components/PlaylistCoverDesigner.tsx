import React, { useMemo, useRef } from 'react';
import { Shuffle, Sliders, Sparkles, Upload } from 'lucide-react';
import {
  COVER_DESIGN_FONTS,
  COVER_EDITORIAL_PRESETS,
  COVER_PHOTO_FILTERS,
  buildDesignedPlaylistCoverDataUrl,
  type CoverDesignTextAlign,
  type CoverEditorialTemplateId,
  type PlaylistCoverDesignConfig,
} from '../utils/playlist-cover-designer.ts';
import { PMusicSwitch } from './PMusicSwitch.tsx';
import { compressImageFileToDataUrl } from '../utils/playlist-artwork.ts';

export type CoverDesignerTabMode = 'quick' | 'pro';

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
  { id: 'bottom-left', label: 'Inferior' },
  { id: 'center', label: 'Centro' },
  { id: 'top-left', label: 'Superior' },
];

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
  const activeFilterId = config.filterId ?? config.bgId ?? 'natural';
  const activeTemplateId = config.templateId ?? 'daily-mix-9';
  const activePhotos =
    config.photoDataUrls && config.photoDataUrls.length > 0
      ? config.photoDataUrls
      : availablePhotos;

  const presetThumbnails = useMemo(() => {
    const samplePhotos = availablePhotos.slice(0, 9);
    return COVER_EDITORIAL_PRESETS.map((preset) => {
      const filter =
        COVER_PHOTO_FILTERS.find((f) => f.id === preset.defaultFilterId) ??
        COVER_PHOTO_FILTERS[0]!;
      return {
        preset,
        filter,
        preview: buildDesignedPlaylistCoverDataUrl({
          title: config.title || 'Mi Playlist',
          templateId: preset.id,
          filterId: filter.id,
          bgId: filter.id,
          photoDataUrls: samplePhotos,
          tiltAngle: preset.defaultTilt,
          photoGap: preset.defaultGap,
          blurAmount: preset.defaultBlur,
          tintOpacity: preset.defaultTint,
          grainEnabled: preset.defaultGrain,
          showPMusicMark: config.showPMusicMark ?? true,
          fontId: preset.defaultFontId,
          textAlign: preset.defaultAlign,
        }),
      };
    });
  }, [availablePhotos, config.showPMusicMark, config.title]);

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
      tiltAngle: preset.defaultTilt,
      photoGap: preset.defaultGap,
      blurAmount: preset.defaultBlur,
      tintOpacity: preset.defaultTint,
      grainEnabled: preset.defaultGrain,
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
      const rotated = [...pool.slice(1), pool[0]!];
      return {
        ...prev,
        photoDataUrls: rotated,
        selectedPhotoIndex: 0,
      };
    });
  };

  return (
    <div data-testid="playlist-cover-designer" className="space-y-3.5">
      {/* Mode Switcher + Photo Shuffle + pMusic Brand Switch */}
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

        <div className="flex items-center gap-2">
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
          <div className="flex items-center gap-1.5 rounded-full bg-white/[0.045] px-2.5 py-1">
            <span className="text-[11px] font-medium text-white/75">Logo pMusic</span>
            <PMusicSwitch
              checked={config.showPMusicMark ?? true}
              onChange={() =>
                onChange((prev) => ({
                  ...prev,
                  showPMusicMark: !(prev.showPMusicMark ?? true),
                }))
              }
              ariaLabel="Mostrar marca pMusic en la portada"
            />
          </div>
        </div>
      </div>

      {tabMode === 'quick' ? (
        <div className="space-y-3.5">
          {/* Quick Title */}
          <div className="space-y-1.5">
            <label className="text-[10.5px] font-bold uppercase tracking-wider text-white/50">
              Título en portada
            </label>
            <input
              type="text"
              maxLength={32}
              value={config.title}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, title: e.target.value }))
              }
              placeholder="Nombre de tu playlist"
              data-testid="cover-title-input"
              className="w-full rounded-[12px] bg-white/[0.065] px-3 py-2 text-xs font-semibold text-white placeholder:text-white/35 focus:bg-white/[0.1] focus:outline-none"
            />
          </div>

          {/* 8 Real-Photo Editorial Presets Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/50">
                Composiciones con tus portadas
              </span>
              <span className="text-[10.5px] text-white/45">
                {availablePhotos.length > 0
                  ? `${availablePhotos.length} fotos de la playlist`
                  : 'Añade pistas o sube tu foto'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {presetThumbnails.map(({ preset, preview }) => {
                const active = activeTemplateId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`cover-preset-${preset.id}`}
                    onClick={() => applyPreset(preset.id)}
                    title={preset.description}
                    className={`group flex flex-col overflow-hidden rounded-[14px] p-1.5 text-left transition-all ${
                      active
                        ? 'bg-white/[0.14] ring-2 ring-white'
                        : 'bg-white/[0.04] hover:bg-white/[0.08]'
                    }`}
                  >
                    <img
                      src={preview}
                      alt={preset.label}
                      className="aspect-square w-full rounded-[10px] object-cover shadow-md transition-transform group-hover:scale-[1.02]"
                    />
                    <span className="mt-1.5 truncate px-0.5 text-[11px] font-bold text-white">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Photographic Color-Grading Filter Strip */}
          <div className="space-y-2">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/50">
              Revelado y filtro fotográfico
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
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all ${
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
        <div className="space-y-3.5" data-testid="cover-pro-editor">
          {/* 1. Portadas reales de la playlist / Foto Hero */}
          <div className="space-y-2.5 rounded-[16px] bg-white/[0.04] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/55">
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
              <div className="flex flex-wrap items-center gap-1.5">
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
                      title={idx === 0 ? 'Portada principal' : `Elegir foto #${idx + 1} como principal`}
                      className={`relative h-10 w-10 overflow-hidden rounded-[8px] transition ${
                        selected
                          ? 'ring-2 ring-white scale-105'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={photo}
                        alt=""
                        className="h-full w-full object-cover"
                      />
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

          {/* 2. Composición y Óptica */}
          <div className="space-y-2.5 rounded-[16px] bg-white/[0.04] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/55">
                Composición y óptica
              </span>
              <div className="flex flex-wrap gap-1">
                {COVER_EDITORIAL_PRESETS.map((preset) => {
                  const active = activeTemplateId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition-colors ${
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

            <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
              <label className="flex items-center justify-between gap-2 text-[11px] text-white/70">
                <span className="w-24 shrink-0">Ángulo collage</span>
                <input
                  type="range"
                  min={-14}
                  max={14}
                  step={1}
                  value={config.tiltAngle ?? -6}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      tiltAngle: Number(e.target.value),
                    }))
                  }
                  className="h-1 flex-1 cursor-pointer accent-white"
                />
                <span className="w-8 text-right tabular-nums text-white/55">
                  {config.tiltAngle ?? -6}°
                </span>
              </label>

              <label className="flex items-center justify-between gap-2 text-[11px] text-white/70">
                <span className="w-24 shrink-0">Separación</span>
                <input
                  type="range"
                  min={0}
                  max={14}
                  step={1}
                  value={config.photoGap ?? 6}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      photoGap: Number(e.target.value),
                    }))
                  }
                  className="h-1 flex-1 cursor-pointer accent-white"
                />
                <span className="w-8 text-right tabular-nums text-white/55">
                  {config.photoGap ?? 6}px
                </span>
              </label>

              <label className="flex items-center justify-between gap-2 text-[11px] text-white/70">
                <span className="w-24 shrink-0">Desenfoque</span>
                <input
                  type="range"
                  min={0}
                  max={16}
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
                <span className="w-8 text-right tabular-nums text-white/55">
                  {config.blurAmount ?? 0}
                </span>
              </label>

              <label className="flex items-center justify-between gap-2 text-[11px] text-white/70">
                <span className="w-24 shrink-0">Viñeta / oscuro</span>
                <input
                  type="range"
                  min={5}
                  max={85}
                  step={1}
                  value={config.tintOpacity ?? 38}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      tintOpacity: Number(e.target.value),
                    }))
                  }
                  className="h-1 flex-1 cursor-pointer accent-white"
                />
                <span className="w-8 text-right tabular-nums text-white/55">
                  {config.tintOpacity ?? 38}%
                </span>
              </label>
            </div>

            <div className="flex items-center gap-4 pt-1">
              <div className="flex items-center gap-2 text-[11px] text-white/75">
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
          </div>

          {/* 3. Revelado de color */}
          <div className="space-y-2 rounded-[16px] bg-white/[0.04] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/55">
                Revelado de color
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10.5px] text-white/70">
                <span>Tinte libre</span>
                <input
                  type="color"
                  value={config.customColor1 ?? '#111622'}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      customColor1: e.target.value,
                    }))
                  }
                  className="h-5 w-6 cursor-pointer rounded bg-transparent"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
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

          {/* 4. Tipografía Pro y Realce */}
          <div className="space-y-2.5 rounded-[16px] bg-white/[0.04] p-3">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/55">
              Tipografía Pro y realce
            </span>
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
                placeholder="Subtítulo opcional (ej. Edición 2026)"
                className="w-full rounded-[10px] bg-white/[0.065] px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {COVER_DESIGN_FONTS.map((f) => {
                const active = config.fontId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onChange((prev) => ({ ...prev, fontId: f.id }))}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap gap-1">
                {TEXT_ALIGN_OPTIONS.map((opt) => {
                  const active = (config.textAlign ?? 'center') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({ ...prev, textAlign: opt.id }))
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
              </div>

              <div className="flex items-center gap-3 text-[10.5px] text-white/70">
                <label className="inline-flex cursor-pointer items-center gap-1">
                  <span>Texto</span>
                  <input
                    type="color"
                    value={config.textColor ?? '#FFFFFF'}
                    onChange={(e) =>
                      onChange((prev) => ({ ...prev, textColor: e.target.value }))
                    }
                    className="h-5 w-6 cursor-pointer rounded bg-transparent"
                  />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1">
                  <span>Realce 3D</span>
                  <input
                    type="color"
                    value={config.accentTextColor ?? '#FBBF24'}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        accentTextColor: e.target.value,
                      }))
                    }
                    className="h-5 w-6 cursor-pointer rounded bg-transparent"
                  />
                </label>
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-white/70">
              <span className="w-24 shrink-0">Tamaño</span>
              <input
                type="range"
                min={0.75}
                max={1.35}
                step={0.05}
                value={config.titleScale ?? 1}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    titleScale: Number(e.target.value),
                  }))
                }
                className="h-1 flex-1 cursor-pointer accent-white"
              />
              <span className="w-10 text-right tabular-nums text-white/55">
                {Math.round((config.titleScale ?? 1) * 100)}%
              </span>
            </label>
          </div>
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
