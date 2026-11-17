#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 theghostonline
"""Bake Ghost Launcher's brand art.

Ghost Launcher is Ghost Play's and Ghost VR's sibling: the same theghostonline.dev ghost with a glyph cut
through its body (Ghost Play has its play triangle, Ghost VR its "VR"), on a plate. Outputs:

  app/ghost-launcher/assets/*.png   splash plate, ghost, corner mask, small mark, wordmark parts, icons
  app/ghost-launcher/art.js         splash placement and sizes (render px), generated
  app/ghost-launcher/sce_sys/*.png  icon0 (512), pic0 and pic1 (1920x1080)
  tools/catalog/art/Ghost-Launcher/icon.png

  gen_art.py [--plate violet|aurora] [--glyph arrow|bag|grid] [--preview <png>]

--preview draws every plate and glyph pair side by side as the home screen shows tiles.
Run with tools/.venv/bin/python (Pillow).
"""
import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
APP = ROOT / "app" / "ghost-launcher"
CATALOG_ART = ROOT / "tools" / "catalog" / "art"
SS = 8

BG = (13, 12, 22)
SOFT = (206, 202, 224)
GHOST_TOP = (252, 251, 255)
GHOST_BOTTOM = (233, 230, 248)
SHADOW = (20, 12, 50)
TILE_RADIUS = 15 / 64
BRAND = (132, 102, 255)

# Project colours (catalog wash), for the aurora plate: everything in one store.
PROJECTS = {
    "hitman": (208, 35, 43), "hla": (242, 140, 40), "bond": (201, 162, 76), "lz4": (47, 168, 98),
    "ps5vr": (47, 127, 224), "updater": (20, 184, 166), "ghost": (132, 102, 255), "nuvio": (192, 77, 255),
}

RENDER = {"width": 1920, "height": 1080}
SPLASH_PLATE = 216
SPLASH_LEFT = (RENDER["width"] - SPLASH_PLATE) // 2
SPLASH_TOP = 354
SMALL_MARK = 48


def down(img, size):
    return img.resize(size, Image.Resampling.BOX)


def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255)
    return m


def lerp(a, b, k):
    return tuple(round(x + (y - x) * k) for x, y in zip(a, b))


def glow_layer(s, cx, cy, r, rgb, alpha=1.0):
    g = Image.new("L", (s, s), 0)
    rr = r * s
    ImageDraw.Draw(g).ellipse((cx * s - rr, cy * s - rr, cx * s + rr, cy * s + rr), fill=round(255 * alpha))
    g = g.filter(ImageFilter.GaussianBlur(rr * 0.5))
    layer = Image.new("RGBA", (s, s), rgb + (255,))
    layer.putalpha(g)
    return layer


def plate_violet(s):
    """Ghost Play's plate: light violet top left to deep violet bottom right."""
    small = 256
    img = Image.new("RGB", (small, small))
    px = img.load()
    stops = [(176, 154, 255), (132, 102, 255), (88, 56, 228), (60, 34, 180)]
    for y in range(small):
        for x in range(small):
            t = (x + y) / (2 * (small - 1)) * (len(stops) - 1)
            i = min(int(t), len(stops) - 2)
            px[x, y] = lerp(stops[i], stops[i + 1], t - i)
    return img.resize((s, s), Image.Resampling.BICUBIC).convert("RGBA")


def plate_aurora(s):
    """A deep violet plate lit from every side by the projects' colours."""
    img = Image.new("RGBA", (s, s), (34, 20, 86, 255))
    p = PROJECTS
    for (cx, cy), rgb, r in (((0.02, 0.05), p["updater"], 0.55), ((0.98, 0.0), p["hitman"], 0.55),
                             ((1.02, 0.62), p["hla"], 0.45), ((0.72, 1.04), p["bond"], 0.42),
                             ((0.2, 1.02), p["lz4"], 0.45), ((-0.02, 0.55), p["ps5vr"], 0.45),
                             ((0.5, 0.45), p["ghost"], 0.5)):
        img = Image.alpha_composite(img, glow_layer(s, cx, cy, r, rgb))
    return img


PLATES = {"violet": plate_violet, "aurora": plate_aurora}


def plate_layer(s, style, radius_k=TILE_RADIUS):
    body = PLATES[style](s)
    light = Image.new("L", (s, s), 0)
    ImageDraw.Draw(light).ellipse((-0.25 * s, -0.55 * s, 0.85 * s, 0.45 * s), fill=46)
    light = light.filter(ImageFilter.GaussianBlur(s * 0.12))
    body = Image.composite(Image.new("RGBA", (s, s), (255, 255, 255, 255)), body, light)
    mask = rounded_mask((s, s), round(s * radius_k)) if radius_k else Image.new("L", (s, s), 255)
    body.putalpha(mask)
    return body, mask


# theghostonline.dev's ghost in its 64-unit tile: a domed head over a zig-zag hem.
GHOST_HEAD = (32, 31, 16)
GHOST_HEM = [(48, 52.5), (42.67, 48.5), (37.33, 52.5), (32, 48.5), (26.67, 52.5), (21.33, 48.5), (16, 52.5)]


def font(name, px):
    return ImageFont.truetype(str(APP / "assets" / f"{name}.ttf"), px)


def glyph_arrow(d, k):
    """A down arrow into a tray: get an app."""
    w = 4.6
    d.rounded_rectangle(((32 - w / 2) * k, 22.5 * k, (32 + w / 2) * k, 34.5 * k), radius=1.0 * k, fill=255)
    d.polygon([(24.6 * k, 31.6 * k), (39.4 * k, 31.6 * k), (32 * k, 39.6 * k)], fill=255)
    t = 3.4
    for box in ((22.8, 36.4, 22.8 + t, 44.6), (41.2 - t, 36.4, 41.2, 44.6), (22.8, 44.6 - t, 41.2, 44.6)):
        d.rounded_rectangle(tuple(v * k for v in box), radius=1.2 * k, fill=255)


def glyph_bag(d, k):
    """A shopping bag: a store."""
    d.rounded_rectangle((23.6 * k, 29.4 * k, 40.4 * k, 44.6 * k), radius=2.6 * k, fill=255)
    r, t = 5.0, 2.7
    d.arc(((32 - r) * k, (29.6 - r) * k, (32 + r) * k, (29.6 + r) * k), 180, 360, fill=255, width=round(t * k))
    d.rectangle(((32 - r) * k, 29.0 * k, (32 - r + t) * k, 31.0 * k), fill=255)
    d.rectangle(((32 + r - t) * k, 29.0 * k, (32 + r) * k, 31.0 * k), fill=255)


def glyph_grid(d, k):
    """Four rounded squares: every app in one place."""
    size, gap = 7.4, 2.4
    x0, y0 = 32 - size - gap / 2, 34.2 - size - gap / 2
    for i in range(2):
        for j in range(2):
            x, y = x0 + i * (size + gap), y0 + j * (size + gap)
            d.rounded_rectangle((x * k, y * k, (x + size) * k, (y + size) * k), radius=1.9 * k, fill=255)


GLYPHS = {"arrow": glyph_arrow, "bag": glyph_bag, "grid": glyph_grid}


def glyph_mask(s, glyph):
    m = Image.new("L", (s, s), 0)
    GLYPHS[glyph](ImageDraw.Draw(m), s / 64)
    return m


def ghost_mask(s, glyph=None):
    k = s / 64
    cx, cy, r = GHOST_HEAD
    head = [(cx + r * math.cos(a), cy + r * math.sin(a)) for a in (math.pi + math.pi * i / 96 for i in range(97))]
    m = Image.new("L", (s, s), 0)
    ImageDraw.Draw(m).polygon([(x * k, y * k) for x, y in head + GHOST_HEM], fill=255)
    return ImageChops.subtract(m, glyph_mask(s, glyph)) if glyph else m


def vertical(size, top, bottom):
    w, h = size
    col = Image.new("RGBA", (1, h))
    for y in range(h):
        col.putpixel((0, y), lerp(top, bottom, y / max(1, h - 1)) + (255,))
    return col.resize((w, h))


def shape_layer(s, mask, shadow=True):
    out = Image.new("RGBA", (s, s), SHADOW + (0,))
    if shadow:
        sh = mask.filter(ImageFilter.GaussianBlur(s * 0.022))
        out.putalpha(ImageChops.offset(sh, 0, round(s * 0.016)).point(lambda v: int(v * 0.45)))
    fill = vertical((s, s), GHOST_TOP, GHOST_BOTTOM)
    fill.putalpha(mask)
    return Image.alpha_composite(out, fill)


def mark(size, style, glyph, radius_k=TILE_RADIUS):
    s = size * SS
    body, _ = plate_layer(s, style, radius_k)
    body = Image.alpha_composite(body, shape_layer(s, ghost_mask(s, glyph)))
    return down(body, (size, size))


def glow(size, center, radius, rgb, alpha):
    g = Image.new("L", size, 0)
    cx, cy = center
    ImageDraw.Draw(g).ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=round(255 * alpha))
    g = g.filter(ImageFilter.GaussianBlur(radius * 0.45))
    layer = Image.new("RGBA", size, rgb + (255,))
    layer.putalpha(g)
    return layer


def mask_png(mask):
    out = Image.new("RGBA", mask.size, (255, 255, 255, 0))
    out.putalpha(mask)
    return out


def wordmark_parts(px_size):
    """"Ghost" in white, and "Launcher" as two white masks (solid, and fading out to the right) the app
    tints in the focused project's colours."""
    s = 4
    f = font("Inter-Bold", px_size * s)
    probe = ImageDraw.Draw(Image.new("L", (1, 1)))
    ghost_w = probe.textlength("Ghost ", font=f)
    asc, desc = f.getmetrics()
    h = asc + desc

    def mask(text):
        w = round(probe.textlength(text, font=f)) + 2 * s
        m = Image.new("L", (w, h), 0)
        ImageDraw.Draw(m).text((0, 0), text, font=f, fill=255)
        return m

    ghost, store = mask("Ghost"), mask("Launcher")
    ramp = Image.new("L", store.size)
    for x in range(store.width):
        v = round(255 * (1 - x / max(1, store.width - 1)))
        for y in range(store.height):
            ramp.putpixel((x, y), v)
    fade = ImageChops.multiply(store, ramp)

    def png(m):
        m = m.resize((round(m.width / s), round(m.height / s)), Image.Resampling.BOX)
        return mask_png(m)

    images = {"word-ghost": png(ghost), "word-launcher": png(store), "word-launcher-fade": png(fade)}
    layout = {"ghost": list(images["word-ghost"].size), "launcher": list(images["word-launcher"].size),
              "launcherLeft": round(ghost_w / s)}
    return {"images": images, "layout": layout}


# --- extra icon masks (36 px and 60 px, like Ghost Play's set) -----------------------------------

def icon_canvas(size):
    s = size * SS
    return Image.new("L", (s, s), 0), s


def icon_grid(size):
    m, s = icon_canvas(size)
    d = ImageDraw.Draw(m)
    u = s / 24
    for x in (4, 13.4):
        for y in (4, 13.4):
            d.rounded_rectangle((x * u, y * u, (x + 6.6) * u, (y + 6.6) * u), radius=1.8 * u, fill=255)
    return down(m, (size, size))


def icon_sparkle(size):
    m, s = icon_canvas(size)
    d = ImageDraw.Draw(m)
    u = s / 24

    def star(cx, cy, r, w):
        pts = []
        for i in range(8):
            a = math.pi / 4 * i - math.pi / 2
            rr = r if i % 2 == 0 else w
            pts.append(((cx + rr * math.cos(a)) * u, (cy + rr * math.sin(a)) * u))
        d.polygon(pts, fill=255)
    star(10, 13, 8.5, 2.2)
    star(18.5, 5.5, 4.2, 1.1)
    return down(m, (size, size))


def icon_rollback(size):
    m, s = icon_canvas(size)
    d = ImageDraw.Draw(m)
    u = s / 24
    d.arc((4.5 * u, 4.5 * u, 19.5 * u, 19.5 * u), 200, 520, fill=255, width=round(2.4 * u))
    d.polygon([(2.2 * u, 9.6 * u), (8.8 * u, 9.0 * u), (4.0 * u, 3.6 * u)], fill=255)
    return down(m, (size, size))


def icon_power(size):
    m, s = icon_canvas(size)
    d = ImageDraw.Draw(m)
    u = s / 24
    d.arc((4 * u, 5 * u, 20 * u, 21 * u), 300, 600, fill=255, width=round(2.4 * u))
    d.rounded_rectangle((10.8 * u, 2.5 * u, 13.2 * u, 12.5 * u), radius=1.2 * u, fill=255)
    return down(m, (size, size))


def icon_shield(size):
    m, s = icon_canvas(size)
    d = ImageDraw.Draw(m)
    u = s / 24
    outer = [(12 * u, 2 * u), (20.5 * u, 5.2 * u), (20 * u, 12 * u), (12 * u, 22 * u), (4 * u, 12 * u), (3.5 * u, 5.2 * u)]
    d.polygon(outer, fill=255)
    inner = Image.new("L", (s, s), 0)
    di = ImageDraw.Draw(inner)
    di.line([(8 * u, 12 * u), (11 * u, 15 * u), (16.5 * u, 9 * u)], fill=255, width=round(2.4 * u), joint="curve")
    m = ImageChops.subtract(m, inner)
    return down(m, (size, size))


EXTRA_ICONS = {"grid": icon_grid, "sparkle": icon_sparkle, "rollback": icon_rollback, "power": icon_power,
               "shield": icon_shield}


def preview(path):
    pairs = [(p, g) for p in PLATES for g in GLYPHS]
    sheet = Image.new("RGBA", (120 + 300 * len(pairs), 470), (24, 24, 30, 255))
    d = ImageDraw.Draw(sheet)
    f = font("Inter-SemiBold", 24)
    for i, (plate, glyph) in enumerate(pairs):
        x = 60 + i * 300
        icon = mark(256, plate, glyph, radius_k=0)
        icon.putalpha(ImageChops.multiply(icon.getchannel("A"), rounded_mask((256, 256), 30)))
        sheet.alpha_composite(icon, (x, 60))
        small = mark(96, plate, glyph, radius_k=0)
        small.putalpha(ImageChops.multiply(small.getchannel("A"), rounded_mask((96, 96), 12)))
        sheet.alpha_composite(small, (x + 80, 340))
        label = f"{chr(65 + i)}  {plate} {glyph}"
        d.text((x + 128 - d.textlength(label, font=f) / 2, 14), label, font=f, fill=SOFT)
    sheet.convert("RGB").save(path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--plate", default="aurora", choices=list(PLATES))
    parser.add_argument("--glyph", default="arrow", choices=list(GLYPHS))
    parser.add_argument("--preview", type=Path)
    args = parser.parse_args()
    if args.preview:
        preview(args.preview)
        return
    style, glyph = args.plate, args.glyph
    assets, sce = APP / "assets", APP / "sce_sys"
    sce.mkdir(exist_ok=True)

    s = SPLASH_PLATE * SS
    body, cover = plate_layer(s, style)
    down(body, (SPLASH_PLATE,) * 2).save(assets / "splash-plate.png")
    ghost = down(shape_layer(s, ghost_mask(s, glyph)), (SPLASH_PLATE,) * 2)
    box = ghost.getchannel("A").getbbox()
    ghost.crop(box).save(assets / "splash-ghost.png")
    corners = Image.new("RGBA", (SPLASH_PLATE,) * 2, BG + (255,))
    corners.putalpha(ImageChops.invert(down(cover, (SPLASH_PLATE,) * 2)))
    corners.save(assets / "splash-corners.png")
    mark(SMALL_MARK, style, glyph).save(assets / "mark-small.png")
    down(shape_layer(SMALL_MARK * SS, ghost_mask(SMALL_MARK * SS, glyph)), (SMALL_MARK, SMALL_MARK)).save(assets / "mark-ghost.png")
    mark(160, style, glyph).save(assets / "mark-large.png")

    parts = wordmark_parts(30)
    for name, img in parts["images"].items():
        img.save(assets / f"{name}.png")
    for name, fn in EXTRA_ICONS.items():
        mask_png(fn(36)).save(assets / "i" / f"{name}.png")
        mask_png(fn(60)).save(assets / "ib" / f"{name}.png")

    (APP / "art.js").write_text(
        "// Generated by tools/art/gen_art.py - do not edit. Render px at the 1920x1080 render.\n"
        f"export const SPLASH = {{plate: {{left: {SPLASH_LEFT}, top: {SPLASH_TOP}, size: {SPLASH_PLATE}}}, "
        f"ghost: {{left: {box[0]}, top: {box[1]}, width: {box[2] - box[0]}, height: {box[3] - box[1]}}}}};\n"
        f"export const SMALL_MARK = {SMALL_MARK};\n"
        f"export const WORD_PARTS = {json.dumps(parts['layout'])};\n"
        "export const BUTTON = 33;\n"
        f"export const BRAND = {{plate: '{style}', glyph: '{glyph}'}};\n")

    icon0 = mark(512, style, glyph, radius_k=0)
    icon0.convert("RGB").save(sce / "icon0.png")
    (CATALOG_ART / "Ghost-Launcher").mkdir(parents=True, exist_ok=True)
    icon0.convert("RGB").save(CATALOG_ART / "Ghost-Launcher" / "icon.png")
    W, H = 1920, 1080
    pic0 = Image.new("RGBA", (W, H), BG + (255,))
    for (x, y), name in (((1180, 380), "ghost"), ((1560, 660), "hla"), ((1400, 200), "hitman"), ((1520, 880), "updater")):
        pic0 = Image.alpha_composite(pic0, glow((W, H), (x, y), 440, PROJECTS[name], 0.15))
    pic0.alpha_composite(mark(420, style, glyph), (1380 - 210, 470 - 210))
    pic0.convert("RGB").save(sce / "pic0.png")
    pic1 = Image.new("RGBA", (W, H), BG + (255,))
    pic1.alpha_composite(Image.open(assets / "splash-plate.png"), (SPLASH_LEFT, SPLASH_TOP))
    pic1.convert("RGB").save(sce / "pic1.png")
    print("plate", style, "glyph", glyph, "splash ghost box", box)


if __name__ == "__main__":
    main()
