import os
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from fontTools.ttLib import TTFont

REPO_ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = REPO_ROOT / "docs" / "assets"
PUBLIC_DIR = REPO_ROOT / "apps" / "web" / "public"
RAW_HERO_BG = Path(
    r"C:\Users\pable\.gemini\antigravity\brain\eb573a05-49a2-4d7a-befe-f517bd089836\pmusic_hero_bg_raw_1796156206283.jpg"
)


def load_pmusic_fonts():
    tmp_dir = Path(tempfile.gettempdir()) / "pmusic_readme_fonts"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    mapping = {
        "display_800": REPO_ROOT
        / "node_modules/@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-800-normal.woff",
        "display_700": REPO_ROOT
        / "node_modules/@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-700-normal.woff",
        "body_700": REPO_ROOT
        / "node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-700-normal.woff",
        "body_600": REPO_ROOT
        / "node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-600-normal.woff",
    }
    out = {}
    for key, src in mapping.items():
        dst = tmp_dir / f"{key}.ttf"
        if not dst.exists() and src.exists():
            tt = TTFont(str(src))
            tt.flavor = None
            tt.save(str(dst))
        out[key] = str(dst) if dst.exists() else r"C:\Windows\Fonts\segoeuib.ttf"
    return out


FONTS = load_pmusic_fonts()


def font(key: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONTS[key], size)


def rounded_mask(size: tuple[int, int], radius: int) -> Image.Image:
    scale = 4
    w, h = size[0] * scale, size[1] * scale
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=radius * scale, fill=255)
    return mask.resize(size, Image.Resampling.LANCZOS)


def clip_rounded(img: Image.Image, radius: int) -> Image.Image:
    out = img.convert("RGBA")
    out.putalpha(rounded_mask(out.size, radius))
    return out


def make_studio_canvas(w: int, h: int, radius: int = 36) -> Image.Image:
    # Smooth smoked-graphite radial depth (never flat OLED black, zero color tint)
    base = Image.new("RGBA", (w, h), (26, 26, 33, 255))
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([int(w * 0.12), -int(h * 0.35), int(w * 0.88), int(h * 0.85)], fill=(62, 62, 76, 155))
    gd.ellipse([-int(w * 0.1), int(h * 0.45), int(w * 0.45), int(h * 1.25)], fill=(48, 48, 60, 125))
    gd.ellipse([int(w * 0.55), int(h * 0.4), int(w * 1.15), int(h * 1.2)], fill=(46, 46, 58, 115))
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    canvas = Image.alpha_composite(base, glow)
    canvas = clip_rounded(canvas, radius)

    border = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    bd = ImageDraw.Draw(border)
    bd.rounded_rectangle([1, 1, w - 2, h - 2], radius=radius - 1, outline=(255, 255, 255, 44), width=2)
    return Image.alpha_composite(canvas, border)


def draw_shadow_box(
    canvas: Image.Image, box: tuple[int, int, int, int], radius: int, blur: int = 24, alpha: int = 125, offset_y: int = 14
) -> Image.Image:
    x0, y0, x1, y1 = box
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.rounded_rectangle([x0, y0 + offset_y, x1, y1 + offset_y], radius=radius, fill=(0, 0, 0, alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    return Image.alpha_composite(canvas, layer)


def draw_pill(
    canvas: Image.Image,
    x: int,
    y: int,
    text: str,
    fnt: ImageFont.FreeTypeFont,
    active: bool = False,
    height: int = 40,
    pad_x: int = 22,
) -> tuple[Image.Image, int]:
    d_tmp = ImageDraw.Draw(canvas)
    tb = d_tmp.textbbox((0, 0), text, font=fnt)
    tw = tb[2] - tb[0]
    th = tb[3] - tb[1]
    pw = tw + pad_x * 2
    r = height // 2

    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    if active:
        od.rounded_rectangle([x, y, x + pw, y + height], radius=r, fill=(255, 255, 255, 248), outline=(255, 255, 255, 255), width=1)
        t_color = (16, 16, 22, 255)
    else:
        od.rounded_rectangle([x, y, x + pw, y + height], radius=r, fill=(255, 255, 255, 26), outline=(255, 255, 255, 58), width=1)
        t_color = (242, 242, 248, 255)

    tx = x + (pw - tw) // 2 - tb[0]
    ty = y + (height - th) // 2 - tb[1]
    od.text((tx, ty), text, font=fnt, fill=t_color)
    return Image.alpha_composite(canvas, overlay), pw


def extract_white_wordmark() -> Image.Image:
    src = Image.open(PUBLIC_DIR / "pmusic-discord-cover.png").convert("RGBA")
    px = src.load()
    w, h = src.size
    out = Image.new("RGBA", (w, h), (255, 255, 255, 0))
    opx = out.load()
    min_x, min_y, max_x, max_y = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            lum = (r + g + b) / 3.0
            if lum > 42:
                a = int(min(255, max(0, (lum - 42.0) / 185.0 * 255.0)))
                opx[x, y] = (255, 255, 255, a)
                if a > 30:
                    if x < min_x:
                        min_x = x
                    if y < min_y:
                        min_y = y
                    if x > max_x:
                        max_x = x
                    if y > max_y:
                        max_y = y
    pad = 8
    return out.crop((max(0, min_x - pad), max(0, min_y - pad), min(w, max_x + pad), min(h, max_y + pad)))


def extract_p_mark_badge(size: int) -> Image.Image:
    # Smoked-glass squircle container holding official chunky puffy p icon
    badge = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bd = ImageDraw.Draw(badge)
    r = int(size * 0.28)
    bd.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=(32, 32, 40, 255), outline=(255, 255, 255, 58), width=2)
    p_img = Image.open(PUBLIC_DIR / "pmusic-p-transparent.png").convert("RGBA")
    # Crop tight around non-transparent p glyph
    bbox = p_img.getbbox()
    if bbox:
        p_img = p_img.crop(bbox)
    inner = int(size * 0.62)
    pw, ph = p_img.size
    scale = min(inner / pw, inner / ph)
    p_resized = p_img.resize((int(pw * scale), int(ph * scale)), Image.Resampling.LANCZOS)
    px = (size - p_resized.width) // 2
    py = (size - p_resized.height) // 2
    badge.alpha_composite(p_resized, (px, py))
    return badge


def build_hero():
    W, H = 1600, 620
    bg = Image.open(RAW_HERO_BG).convert("RGBA")
    target_w = W
    target_h = int(bg.height * (W / bg.width))
    bg = bg.resize((target_w, target_h), Image.Resampling.LANCZOS)
    top = (target_h - H) // 2
    bg = bg.crop((0, top, W, top + H))
    canvas = clip_rounded(bg, 40)

    # Frosted smoked-graphite central glass capsule (preserves visible 3D balloons left & right)
    cw, ch = 780, 412
    cx0 = (W - cw) // 2
    cy0 = (H - ch) // 2
    cx1, cy1 = cx0 + cw, cy0 + ch

    canvas = draw_shadow_box(canvas, (cx0, cy0, cx1, cy1), radius=54, blur=28, alpha=110, offset_y=16)

    blurred_crop = canvas.crop((cx0, cy0, cx1, cy1)).filter(ImageFilter.GaussianBlur(22))
    glass_tint = Image.new("RGBA", (cw, ch), (28, 28, 36, 152))
    frosted = Image.alpha_composite(blurred_crop, glass_tint)
    frosted = clip_rounded(frosted, 54)
    canvas.alpha_composite(frosted, (cx0, cy0))

    rim = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    rd.rounded_rectangle([cx0, cy0, cx1, cy1], radius=54, outline=(255, 255, 255, 52), width=2)
    rd.rounded_rectangle([1, 1, W - 2, H - 2], radius=39, outline=(255, 255, 255, 38), width=2)
    canvas = Image.alpha_composite(canvas, rim)

    # Composite authentic chunky white pMusic wordmark
    wm = extract_white_wordmark()
    wm_target_w = 470
    wm_target_h = int(wm.height * (wm_target_w / wm.width))
    wm = wm.resize((wm_target_w, wm_target_h), Image.Resampling.LANCZOS)
    wm_x = (W - wm_target_w) // 2
    wm_y = cy0 + 54

    # Soft studio glow behind wordmark
    glow_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    alpha_mask = wm.split()[3]
    white_glow = Image.new("RGBA", wm.size, (255, 255, 255, 70))
    white_glow.putalpha(alpha_mask)
    glow_layer.alpha_composite(white_glow, (wm_x, wm_y))
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(16))
    canvas = Image.alpha_composite(canvas, glow_layer)
    canvas.alpha_composite(wm, (wm_x, wm_y))

    # Tagline in Plus Jakarta Sans Bold (pure platinum silver-white)
    sub_fnt = font("body_700", 25)
    sub_txt = "Tu música en alta calidad · Windows, Android y Web"
    d = ImageDraw.Draw(canvas)
    tb = d.textbbox((0, 0), sub_txt, font=sub_fnt)
    tw = tb[2] - tb[0]
    d.text(((W - tw) // 2 - tb[0], wm_y + wm_target_h + 26), sub_txt, font=sub_fnt, fill=(228, 228, 236, 255))

    # Centered monochrome pMusic pill row
    pill_fnt = font("display_700", 19)
    pills = [
        ("v0.25.4", True),
        ("FLAC Lossless", False),
        ("Liquid Glass", False),
        ("Waze & Android Auto", False),
    ]
    gap = 14
    widths = []
    for label, _ in pills:
        bb = d.textbbox((0, 0), label, font=pill_fnt)
        widths.append((bb[2] - bb[0]) + 40)
    total_pw = sum(widths) + gap * (len(pills) - 1)
    px = (W - total_pw) // 2
    py = cy1 - 86
    for (label, active), pw in zip(pills, widths):
        canvas, actual_w = draw_pill(canvas, px, py, label, pill_fnt, active=active, height=42, pad_x=20)
        px += actual_w + gap

    out_path = ASSETS_DIR / "pmusic-hero.png"
    canvas.save(out_path, "PNG", optimize=True)
    print(f"Saved {out_path} ({canvas.size})")


def build_desktop_showcase():
    W, H = 1600, 690
    canvas = make_studio_canvas(W, H, radius=36)

    # Header bar
    badge = extract_p_mark_badge(56)
    canvas.alpha_composite(badge, (54, 38))

    d = ImageDraw.Draw(canvas)
    title_fnt = font("display_800", 34)
    d.text((126, 45), "pMusic Desktop", font=title_fnt, fill=(255, 255, 255, 255))

    pill_fnt = font("body_700", 17)
    right_pills = [("Windows x64", True), ("FLAC Lossless", False), ("Letras LRCLIB", False), ("Liquid Glass", False)]
    gap = 12
    widths = [(d.textbbox((0, 0), t, font=pill_fnt)[2] - d.textbbox((0, 0), t, font=pill_fnt)[0]) + 36 for t, _ in right_pills]
    rx = W - 54 - (sum(widths) + gap * (len(right_pills) - 1))
    for label, active in right_pills:
        canvas, aw = draw_pill(canvas, rx, 47, label, pill_fnt, active=active, height=38, pad_x=18)
        rx += aw + gap

    # Two real desktop screenshots side-by-side (2880x1800 -> 720x450)
    sw, sh = 720, 450
    shots = [
        (54, 126, ASSETS_DIR / "desktop-home.png", "Inicio editorial · Daily Mix & Radar"),
        (826, 126, ASSETS_DIR / "desktop-now-playing.png", "Reproduciendo ahora · Fondo adaptativo"),
    ]
    cap_fnt = font("body_600", 19)
    for sx, sy, img_path, caption in shots:
        canvas = draw_shadow_box(canvas, (sx, sy, sx + sw, sy + sh), radius=24, blur=26, alpha=130, offset_y=16)
        shot = Image.open(img_path).convert("RGBA").resize((sw, sh), Image.Resampling.LANCZOS)
        shot = clip_rounded(shot, 24)
        canvas.alpha_composite(shot, (sx, sy))

        rim = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        rd = ImageDraw.Draw(rim)
        rd.rounded_rectangle([sx, sy, sx + sw, sy + sh], radius=24, outline=(255, 255, 255, 44), width=2)
        canvas = Image.alpha_composite(canvas, rim)

        # Minimal centered caption pill under each screenshot
        cd = ImageDraw.Draw(canvas)
        cb = cd.textbbox((0, 0), caption, font=cap_fnt)
        cw = (cb[2] - cb[0]) + 44
        canvas, _ = draw_pill(canvas, sx + (sw - cw) // 2, sy + sh + 26, caption, cap_fnt, active=False, height=38, pad_x=22)

    out_path = ASSETS_DIR / "pmusic-showcase-desktop.png"
    canvas.save(out_path, "PNG", optimize=True)
    print(f"Saved {out_path} ({canvas.size})")


def build_mobile_showcase():
    W, H = 1600, 780
    canvas = make_studio_canvas(W, H, radius=36)

    # Subtle ambient silver-white glow behind phone stage on right
    stage_glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(stage_glow)
    sd.ellipse([860, 80, 1540, 720], fill=(255, 255, 255, 22))
    stage_glow = stage_glow.filter(ImageFilter.GaussianBlur(95))
    canvas = Image.alpha_composite(canvas, stage_glow)

    # Left branded editorial column
    badge = extract_p_mark_badge(76)
    canvas.alpha_composite(badge, (68, 96))

    d = ImageDraw.Draw(canvas)
    title_fnt = font("display_800", 54)
    d.text((68, 198), "pMusic Android", font=title_fnt, fill=(255, 255, 255, 255))

    body_fnt = font("body_600", 24)
    d.text((68, 280), "Tu biblioteca en FLAC con caché offline,", font=body_fnt, fill=(208, 208, 220, 255))
    d.text((68, 316), "navegación flotante y soporte nativo", font=body_fnt, fill=(208, 208, 220, 255))
    d.text((68, 352), "para Waze y Android Auto.", font=body_fnt, fill=(208, 208, 220, 255))

    # Two rows of crisp monochrome pills
    pill_fnt = font("body_700", 19)
    canvas, w1 = draw_pill(canvas, 68, 424, "APK v0.25.4", pill_fnt, active=True, height=44, pad_x=22)
    canvas, _ = draw_pill(canvas, 68 + w1 + 14, 424, "Waze & Android Auto", pill_fnt, active=False, height=44, pad_x=22)
    canvas, w3 = draw_pill(canvas, 68, 482, "Audio y Carátulas Offline", pill_fnt, active=False, height=44, pad_x=22)
    canvas, _ = draw_pill(canvas, 68 + w3 + 14, 482, "OTA en Splash", pill_fnt, active=False, height=44, pad_x=22)

    # Smoked-glass highlights strip on bottom left
    card_x0, card_y0, card_x1, card_y1 = 68, 566, 738, 692
    card_overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    co_d = ImageDraw.Draw(card_overlay)
    co_d.rounded_rectangle([card_x0, card_y0, card_x1, card_y1], radius=26, fill=(255, 255, 255, 16), outline=(255, 255, 255, 42), width=1)
    spec_fnt = font("body_700", 20)
    spec_sub = font("body_600", 18)
    co_d.text((card_x0 + 28, card_y0 + 24), "MediaBrowserService + Servicio Foreground", font=spec_fnt, fill=(255, 255, 255, 255))
    co_d.text((card_x0 + 28, card_y0 + 56), "Controles en pantalla de bloqueo, widgets y avisos de nueva versión.", font=spec_sub, fill=(185, 185, 198, 255))
    canvas = Image.alpha_composite(canvas, card_overlay)

    # Two sleek titanium-graphite phone mockups on right side
    phones = [
        (842, 62, ASSETS_DIR / "mobile-home.png"),
        (1196, 82, ASSETS_DIR / "mobile-now-playing.png"),
    ]
    scr_w, scr_h = 294, 636
    bezel = 12
    for px, py, img_path in phones:
        fw, fh = scr_w + bezel * 2, scr_h + bezel * 2
        canvas = draw_shadow_box(canvas, (px, py, px + fw, py + fh), radius=46, blur=30, alpha=145, offset_y=18)

        frame = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        fd = ImageDraw.Draw(frame)
        fd.rounded_rectangle([px, py, px + fw, py + fh], radius=46, fill=(28, 28, 34, 255), outline=(255, 255, 255, 72), width=2)
        fd.rounded_rectangle([px + 3, py + 3, px + fw - 3, py + fh - 3], radius=43, outline=(255, 255, 255, 24), width=1)
        canvas = Image.alpha_composite(canvas, frame)

        shot = Image.open(img_path).convert("RGBA").resize((scr_w, scr_h), Image.Resampling.LANCZOS)
        shot = clip_rounded(shot, 36)
        canvas.alpha_composite(shot, (px + bezel, py + bezel))

    out_path = ASSETS_DIR / "pmusic-showcase-mobile.png"
    canvas.save(out_path, "PNG", optimize=True)
    print(f"Saved {out_path} ({canvas.size})")


if __name__ == "__main__":
    build_hero()
    build_desktop_showcase()
    build_mobile_showcase()
