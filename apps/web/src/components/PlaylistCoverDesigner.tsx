import React, { useMemo, useState } from 'react';
import {
  Check,
  Disc3,
  Flame,
  Headphones,
  Heart,
  Music,
  Shuffle,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';
import {
  COVER_DESIGN_BACKGROUNDS,
  COVER_DESIGN_BADGES,
  COVER_DESIGN_FONTS,
  COVER_DESIGN_ICONS,
  COVER_DESIGN_PATTERNS,
  buildDesignedPlaylistCoverDataUrl,
  randomizePlaylistCoverDesign,
  type CoverDesignIconId,
  type PlaylistCoverDesignConfig,
} from '../utils/playlist-cover-designer.ts';

interface PlaylistCoverDesignerProps {
  initialTitle: string;
  onSave: (dataUrl: string) => Promise<void> | void;
}

function renderSmallIcon(iconId: CoverDesignIconId): React.ReactNode {
  switch (iconId) {
    case 'music':
      return <Music className="h-3.5 w-3.5" />;
    case 'disc':
      return <Disc3 className="h-3.5 w-3.5" />;
    case 'flame':
      return <Flame className="h-3.5 w-3.5" />;
    case 'heart':
      return <Heart className="h-3.5 w-3.5" />;
    case 'sparkles':
      return <Sparkles className="h-3.5 w-3.5" />;
    case 'zap':
      return <Zap className="h-3.5 w-3.5" />;
    case 'star':
      return <Star className="h-3.5 w-3.5" />;
    case 'headphones':
      return <Headphones className="h-3.5 w-3.5" />;
    default:
      return <span className="text-[10px] font-bold">×</span>;
  }
}

export const PlaylistCoverDesigner: React.FC<PlaylistCoverDesignerProps> = ({
  initialTitle,
  onSave,
}) => {
  const [config, setConfig] = useState<PlaylistCoverDesignConfig>(() => ({
    title: initialTitle.trim() || 'Mi Playlist',
    badge: 'MIX',
    bgId: COVER_DESIGN_BACKGROUNDS[0]!.id,
    patternId: 'dailymix',
    fontId: 'impact',
    iconId: 'sparkles',
  }));
  const [saving, setSaving] = useState(false);

  const previewUrl = useMemo(() => buildDesignedPlaylistCoverDataUrl(config), [config]);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(previewUrl);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="playlist-cover-designer" className="space-y-3.5">
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
        <div className="flex flex-col items-center gap-2 shrink-0">
          <img
            src={previewUrl}
            alt="Vista previa de portada"
            className="h-36 w-36 rounded-[16px] object-cover shadow-[0_14px_34px_rgba(0,0,0,0.65)] ring-1 ring-white/15 sm:h-40 sm:w-40"
          />
          <button
            type="button"
            data-testid="designer-randomize-btn"
            onClick={() => setConfig(randomizePlaylistCoverDesign(config.title))}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-white/20"
          >
            <Shuffle className="h-3 w-3" />
            <span>Aleatorio</span>
          </button>
        </div>

        <div className="w-full min-w-0 flex-1 space-y-2.5">
          <div>
            <label className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-white/55">
              Texto de portada
            </label>
            <input
              type="text"
              maxLength={36}
              value={config.title}
              onChange={(e) => setConfig((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Ej: Noche de Verano"
              className="pm-input w-full rounded-full px-3 py-1.5 text-xs text-white"
            />
          </div>

          <div>
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-white/55">
              Fondo
            </div>
            <div className="flex flex-wrap gap-1.5">
              {COVER_DESIGN_BACKGROUNDS.map((bg) => {
                const selected = config.bgId === bg.id;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    aria-label={`Fondo ${bg.label}`}
                    title={bg.label}
                    onClick={() => setConfig((prev) => ({ ...prev, bgId: bg.id }))}
                    className={`h-6 w-6 rounded-full transition ${
                      selected ? 'ring-2 ring-white ring-offset-2 ring-offset-[#141414] scale-105' : 'opacity-85 hover:opacity-100'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${bg.c1} 0%, ${bg.c2} 58%, ${bg.c3} 100%)`,
                    }}
                  />
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-white/55">
              Estilo y patrón
            </div>
            <div className="flex flex-wrap gap-1.5">
              {COVER_DESIGN_PATTERNS.map((pat) => (
                <button
                  key={pat.id}
                  type="button"
                  onClick={() => setConfig((prev) => ({ ...prev, patternId: pat.id }))}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    config.patternId === pat.id
                      ? 'bg-white text-[#09090B]'
                      : 'bg-white/[0.08] text-white/80 hover:bg-white/[0.15]'
                  }`}
                >
                  {pat.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-white/55">
            Estilo de letra
          </div>
          <div className="flex flex-wrap gap-1.5">
            {COVER_DESIGN_FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, fontId: f.id }))}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  config.fontId === f.id
                    ? 'bg-white text-[#09090B]'
                    : 'bg-white/[0.08] text-white/80 hover:bg-white/[0.15]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-white/55">
            Etiqueta rápida
          </div>
          <div className="flex flex-wrap gap-1">
            {COVER_DESIGN_BADGES.map((b) => (
              <button
                key={b.id || 'none'}
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, badge: b.id }))}
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold transition ${
                  config.badge === b.id
                    ? 'bg-white text-[#09090B]'
                    : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.15]'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-white/55">
          Icono de esquina
        </div>
        <div className="flex flex-wrap gap-1.5">
          {COVER_DESIGN_ICONS.map((ic) => (
            <button
              key={ic.id}
              type="button"
              aria-label={`Icono ${ic.label}`}
              title={ic.label}
              onClick={() => setConfig((prev) => ({ ...prev, iconId: ic.id }))}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition ${
                config.iconId === ic.id
                  ? 'bg-white text-[#09090B]'
                  : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.15]'
              }`}
            >
              {renderSmallIcon(ic.id)}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        disabled={saving}
        data-testid="save-designed-cover-btn"
        onClick={() => void handleSave()}
        className="flex w-full items-center justify-center gap-1.5 rounded-full bg-white py-2 text-xs font-extrabold text-[#08080A] transition hover:bg-white/90 disabled:opacity-60"
      >
        <Check className="h-3.5 w-3.5" />
        <span>{saving ? 'Guardando portada…' : 'Guardar portada diseñada'}</span>
      </button>
    </div>
  );
};
