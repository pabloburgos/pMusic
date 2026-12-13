import React, { useMemo, useRef } from 'react';
import { Sliders, Sparkles, Upload } from 'lucide-react';
import {
  COVER_DESIGN_BACKGROUNDS,
  COVER_DESIGN_FONTS,
  COVER_EDITORIAL_PRESETS,
  buildDesignedPlaylistCoverDataUrl,
  type CoverDesignBgMode,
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
  /** Optional legacy callback kept so standalone mounts work without props */
  onSave?: () => void;
}

const TEXT_ALIGN_OPTIONS: ReadonlyArray<{ id: CoverDesignTextAlign; label: string }> = [
  { id: 'bottom-left', label: 'Inferior' },
  { id: 'center', label: 'Centro' },
  { id: 'top-left', label: 'Superior' },
  { id: 'split', label: 'Clásico' },
];

const BG_MODE_OPTIONS: ReadonlyArray<{ id: CoverDesignBgMode; label: string }> = [
  { id: 'mosaic', label: 'Mosaico' },
  { id: 'photo', label: 'Foto' },
  { id: 'art', label: 'Degradado' },
];

export const PlaylistCoverDesigner: React.FC<PlaylistCoverDesignerProps> = ({
  config,
  onChange,
  tabMode,
  onTabModeChange,
  availablePhotos,
  onAddPhoto,
}) => {
  const customPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const presetThumbnails = useMemo(() => {
    const samplePhotos = availablePhotos.slice(0, 4);
    return COVER_EDITORIAL_PRESETS.map((preset) => {
      const palette =
        COVER_DESIGN_BACKGROUNDS.find((b) => b.id === preset.defaultBgId) ??
        COVER_DESIGN_BACKGROUNDS[0]!;
      return {
        preset,
        palette,
        preview: buildDesignedPlaylistCoverDataUrl({
          title: config.title || 'Mi Playlist',
          templateId: preset.id,
          bgMode:
            samplePhotos.length > 0 && preset.defaultBgMode !== 'art'
              ? preset.defaultBgMode
              : 'art',
          bgId: palette.id,
          photoDataUrls: samplePhotos,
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
      bgId:
        preset.id === 'editorial-paper'
          ? 'editorial-cream'
          : preset.defaultBgId,
      customColor1: undefined,
      customColor2: undefined,
      textColor: undefined,
      bgMode:
        availablePhotos.length > 0 && preset.defaultBgMode !== 'art'
          ? preset.defaultBgMode
          : 'art',
      fontId: preset.defaultFontId,
      textAlign: preset.defaultAlign,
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
      const dataUrl = await compressImageFileToDataUrl(file, 420, 420);
      onAddPhoto(dataUrl);
      onChange((prev) => ({
        ...prev,
        bgMode: 'photo',
        photoDataUrls: [dataUrl, ...(prev.photoDataUrls ?? []).slice(0, 3)],
        selectedPhotoIndex: 0,
      }));
    } catch {
      // ignore invalid file
    }
  };

  return (
    <div data-testid="playlist-cover-designer" className="space-y-3.5">
      {/* Mode Switcher */}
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

        <label className="inline-flex cursor-pointer items-center gap-2 text-[11.5px] font-semibold text-white/75">
          <span>Logo pMusic</span>
          <PMusicSwitch
            checked={config.showPMusicMark ?? true}
            onChange={() =>
              onChange((prev) => ({ ...prev, showPMusicMark: !(prev.showPMusicMark ?? true) }))
            }
            ariaLabel="Mostrar marca pMusic en la portada"
          />
        </label>
      </div>

      {tabMode === 'quick' ? (
        <div className="space-y-3.5">
          {/* Quick Title */}
          <div>
            <label className="mb-1.5 block text-[10.5px] font-bold uppercase tracking-wider text-white/55">
              Título en portada
            </label>
            <input
              type="text"
              maxLength={36}
              value={config.title}
              onChange={(e) => onChange((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Nombre de tu playlist"
              className="w-full rounded-full bg-white/[0.07] px-3.5 py-2 text-xs font-medium text-white placeholder:text-white/40 transition-colors focus:bg-white/[0.11] focus:outline-none"
            />
          </div>

          {/* Visual 4x2 Editorial Presets Grid */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-white/55">
                Estilos editoriales pMusic
              </span>
              <span className="text-[10.5px] text-white/45">
                {availablePhotos.length > 0 ? 'Usa tus portadas reales' : 'Arte editorial'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {presetThumbnails.map(({ preset, preview }) => {
                const selected = (config.templateId ?? 'editorial-mosaic') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`cover-preset-${preset.id}`}
                    onClick={() => applyPreset(preset.id)}
                    className={`group flex flex-col gap-1.5 rounded-[14px] p-1.5 text-left transition-all ${
                      selected
                        ? 'bg-white/[0.14] ring-2 ring-white/85'
                        : 'bg-white/[0.04] hover:bg-white/[0.09]'
                    }`}
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-[10px] bg-black/40">
                      <img
                        src={preview}
                        alt={preset.label}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <span className="truncate px-1 text-[11px] font-bold text-white/90">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Palette Row */}
          <div>
            <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-white/55">
              Ambiente de color
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {COVER_DESIGN_BACKGROUNDS.map((bg) => {
                const selected = !config.customColor1 && config.bgId === bg.id;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    aria-label={`Color ${bg.label}`}
                    title={bg.label}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        bgId: bg.id,
                        customColor1: undefined,
                        customColor2: undefined,
                        textColor: undefined,
                      }))
                    }
                    className={`h-6 w-6 rounded-full transition-transform ${
                      selected
                        ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#141418]'
                        : 'opacity-85 hover:scale-105 hover:opacity-100'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${bg.c1} 0%, ${bg.c2} 55%, ${bg.c3} 100%)`,
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Pro Section 1: Background & Photo Source */}
          <div className="space-y-2.5 rounded-[16px] bg-white/[0.045] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                Fondo y foto base
              </span>
              <div className="inline-flex rounded-full bg-white/[0.06] p-0.5">
                {BG_MODE_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChange((prev) => ({ ...prev, bgMode: m.id }))}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      (config.bgMode ?? 'mosaic') === m.id
                        ? 'bg-white text-[#08080A]'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {availablePhotos.length > 0 && config.bgMode !== 'art' && (
              <div className="flex flex-wrap items-center gap-2">
                {availablePhotos.map((src, idx) => {
                  const selected =
                    config.bgMode === 'photo' && (config.selectedPhotoIndex ?? 0) === idx;
                  return (
                    <button
                      key={`cover-src-${idx}`}
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          bgMode: 'photo',
                          selectedPhotoIndex: idx,
                        }))
                      }
                      className={`h-11 w-11 overflow-hidden rounded-[10px] transition ${
                        selected ? 'ring-2 ring-white scale-105' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img src={src} alt="" className="h-full w-full object-cover" />
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => customPhotoInputRef.current?.click()}
                  className="inline-flex h-11 items-center gap-1.5 rounded-[10px] bg-white/[0.08] px-3 text-[11px] font-semibold text-white/85 hover:bg-white/[0.15]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Foto propia</span>
                </button>
              </div>
            )}

            {availablePhotos.length === 0 && (
              <button
                type="button"
                onClick={() => customPhotoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-[11px] font-semibold text-white/85 hover:bg-white/[0.15]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Añadir imagen de fondo</span>
              </button>
            )}

            <input
              ref={customPhotoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void handleUploadBgPhoto(e)}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {COVER_DESIGN_BACKGROUNDS.map((bg) => {
                  const selected = !config.customColor1 && config.bgId === bg.id;
                  return (
                    <button
                      key={bg.id}
                      type="button"
                      aria-label={`Color ${bg.label}`}
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          bgId: bg.id,
                          customColor1: undefined,
                          customColor2: undefined,
                        }))
                      }
                      className={`h-5 w-5 rounded-full transition ${
                        selected ? 'ring-2 ring-white scale-110' : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{
                        background: `linear-gradient(135deg, ${bg.c2}, ${bg.c3})`,
                      }}
                    />
                  );
                })}
              </div>

              <div className="flex items-center gap-2 text-[11px] text-white/70">
                <label className="inline-flex items-center gap-1">
                  <span>Color 1</span>
                  <input
                    type="color"
                    aria-label="Color principal personalizado"
                    value={
                      config.customColor1 ??
                      COVER_DESIGN_BACKGROUNDS.find((b) => b.id === config.bgId)?.c2 ??
                      '#6D28D9'
                    }
                    onChange={(e) =>
                      onChange((prev) => ({ ...prev, customColor1: e.target.value }))
                    }
                    className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  />
                </label>
                <label className="inline-flex items-center gap-1">
                  <span>Luz</span>
                  <input
                    type="color"
                    aria-label="Color de luz personalizado"
                    value={
                      config.customColor2 ??
                      COVER_DESIGN_BACKGROUNDS.find((b) => b.id === config.bgId)?.c3 ??
                      '#EC4899'
                    }
                    onChange={(e) =>
                      onChange((prev) => ({ ...prev, customColor2: e.target.value }))
                    }
                    className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Pro Section 2: Atmosphere */}
          <div className="grid grid-cols-1 gap-3 rounded-[16px] bg-white/[0.045] p-3.5 sm:grid-cols-2">
            <label className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-white/75">
                <span>Desenfoque fondo</span>
                <span className="tabular-nums text-white/55">{config.blurAmount ?? 0}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                step={1}
                value={config.blurAmount ?? 0}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, blurAmount: Number(e.target.value) }))
                }
                className="pm-range-liner-volume w-full cursor-pointer"
                style={{ '--pm-fill': `${((config.blurAmount ?? 0) / 16) * 100}%` } as React.CSSProperties}
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between text-[11px] font-semibold text-white/75">
                <span>Intensidad de color</span>
                <span className="tabular-nums text-white/55">{config.tintOpacity ?? 52}%</span>
              </div>
              <input
                type="range"
                min={8}
                max={90}
                step={2}
                value={config.tintOpacity ?? 52}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, tintOpacity: Number(e.target.value) }))
                }
                className="pm-range-liner-volume w-full cursor-pointer"
                style={{ '--pm-fill': `${((config.tintOpacity ?? 52) / 90) * 100}%` } as React.CSSProperties}
              />
            </label>

            <div className="flex items-center justify-between sm:col-span-2">
              <span className="text-[11px] font-semibold text-white/75">
                Textura de grano editorial
              </span>
              <PMusicSwitch
                checked={config.grainEnabled ?? true}
                onChange={() =>
                  onChange((prev) => ({ ...prev, grainEnabled: !(prev.grainEnabled ?? true) }))
                }
                ariaLabel="Activar grano editorial"
              />
            </div>
          </div>

          {/* Pro Section 3: Typography */}
          <div className="space-y-2.5 rounded-[16px] bg-white/[0.045] p-3.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                maxLength={36}
                value={config.title}
                onChange={(e) => onChange((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Título principal"
                className="w-full rounded-full bg-white/[0.07] px-3.5 py-2 text-xs text-white placeholder:text-white/40 focus:bg-white/[0.11] focus:outline-none"
              />
              <input
                type="text"
                maxLength={44}
                value={config.subtitle ?? ''}
                onChange={(e) => onChange((prev) => ({ ...prev, subtitle: e.target.value }))}
                placeholder="Subtítulo opcional"
                className="w-full rounded-full bg-white/[0.07] px-3.5 py-2 text-xs text-white placeholder:text-white/40 focus:bg-white/[0.11] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {COVER_DESIGN_FONTS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onChange((prev) => ({ ...prev, fontId: f.id }))}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    config.fontId === f.id
                      ? 'bg-white text-[#08080A]'
                      : 'bg-white/[0.07] text-white/75 hover:bg-white/[0.14]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap gap-1">
                {TEXT_ALIGN_OPTIONS.map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => onChange((prev) => ({ ...prev, textAlign: al.id }))}
                    className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                      (config.textAlign ?? 'bottom-left') === al.id
                        ? 'bg-white text-[#08080A]'
                        : 'bg-white/[0.07] text-white/70 hover:bg-white/[0.14]'
                    }`}
                  >
                    {al.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="range"
                  aria-label="Tamaño de letra"
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  value={config.titleScale ?? 1}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, titleScale: Number(e.target.value) }))
                  }
                  className="pm-range-liner-volume w-20 cursor-pointer"
                  style={{ '--pm-fill': `${(((config.titleScale ?? 1) - 0.75) / 0.6) * 100}%` } as React.CSSProperties}
                />
                <input
                  type="color"
                  aria-label="Color de texto"
                  value={config.textColor ?? '#FFFFFF'}
                  onChange={(e) =>
                    onChange((prev) => ({ ...prev, textColor: e.target.value }))
                  }
                  className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent p-0"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
