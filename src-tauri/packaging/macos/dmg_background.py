"""The background of a product's disk image (.dmg), from the brand's tokens. Rule: inst-mac.

    python -I dmg_background.py <facts.json> <Inter.ttf> <out.png>

Writes <out.png> and <out>@2x.png.

files.mjs calls it: it writes the facts from catalogue.json and takes the font from the pinned commit.
The same look as the window of ProAnima Setup (setup/src/widgets.rs, wizard.rs): the canvas, the
tint, glow and texture of the product's family. No words that would need a translation.
Finder writes the labels under the icons itself, black in the light mode and white in the dark one,
so each lies on a plate of a colour with a like contrast to both.
Needs Pillow.
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

SCALE = 4  # drawn larger and reduced: smooth edges


def tinted(image, color, mask):
    image.paste(Image.new("RGB", image.size, color), (0, 0), mask)


def texture(size, name):
    """texture() of setup/src/widgets.rs as a mask, faded out towards the foot like there."""
    w, h = size
    mask = Image.new("L", (w * SCALE, h * SCALE), 0)
    draw = ImageDraw.Draw(mask)

    def line(x1, y1, x2, y2, width, alpha):
        draw.line([v * SCALE for v in (x1, y1, x2, y2)], fill=alpha, width=round(width * SCALE))

    if name == "grid":
        for x in range(24, w, 32):
            line(x, 0, x, h, 1, 15)
        for y in range(24, h, 32):
            line(0, y, w, y, 1, 15)
    elif name == "hatch":
        for x in range(-h, w, 20):
            line(x, h, x + h, 0, 4, 14)
    elif name == "floor":
        middle, horizon = w / 2, h * 0.45
        for i in range(-8, 9):
            line(middle + i * 14, horizon, middle + i * 110, h, 1.5, 40)
        for t in (0, 0.08, 0.2, 0.38, 0.65):
            y = horizon + (h - horizon) * t
            line(0, y, w, y, 1.5, 40)
    elif name != "none":
        raise SystemExit(f"unknown texture {name}: bring it over from setup/src/widgets.rs")
    top = round(mask.height * 0.2)
    fade = Image.new("L", mask.size, 255)
    fade.paste(ImageChops.invert(Image.linear_gradient("L")).resize((mask.width, mask.height - top)), (0, top))
    return ImageChops.multiply(mask, fade)


def backdrop(size, colors, family):
    """The tint from the top down, the light behind the name, then the texture."""
    (w, h), accent = size, colors["accent"]
    image = Image.new("RGB", (w * SCALE, h * SCALE), colors["canvas"])
    fade = Image.linear_gradient("L").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    strength = family["tint"] * 70 / 255
    tone = Image.new("L", image.size, 0)
    tone.paste(fade.resize((w * SCALE, 330 * SCALE)).point(lambda v: round(v * strength)), (0, 0))
    tinted(image, accent, tone)
    radius = round(700 * family["glow_r"]) * SCALE
    light = ImageChops.invert(Image.radial_gradient("L")).resize((radius * 2, radius * 2))
    # radial_gradient reaches 255 in the corners; the circle's edge is at 1/√2 of that.
    edge = 255 * (1 - 2**-0.5)
    strength = family["glow"] * 110 / 255
    light = light.point(lambda v: round(max(0, (v - edge) / (255 - edge)) * 255 * strength))
    spot = Image.new("L", image.size, 0)
    spot.paste(light, (image.width // 2 - radius, 60 * SCALE - radius))
    tinted(image, accent, spot)
    tinted(image, colors["ink"] if family["texture"] == "grid" else accent, texture(size, family["texture"]))
    return image


def main(facts_file, font_file, out):
    facts = json.loads(Path(facts_file).read_text(encoding="utf-8"))
    c, dmg = facts["colors"], facts["dmg"]
    size = w, h = dmg["window"]
    app, folder = dmg["app"], dmg["applications"]
    image = backdrop(size, c, facts["family"])
    draw = ImageDraw.Draw(image)

    def font(points, weight):
        face = ImageFont.truetype(font_file, points * SCALE)
        # Inter has two axes: the optical size and the weight.
        face.set_variation_by_axes([min(max(points, 14), 32), weight])
        return face

    def box(left, top, right, bottom, radius, **paint):
        draw.rounded_rectangle([v * SCALE for v in (left, top, right, bottom)], radius * SCALE, **paint)

    def text(y, line, face, color):
        draw.text((w * SCALE / 2, y * SCALE), line, font=face, fill=color, anchor="mm")

    text(52, facts["name"], font(30, 600), c["ink"])
    text(82, facts["endorsement"], font(13, 400), c["muted"])

    # Cards under the icons (128 pt) and plates under their labels.
    for x, y in (app, folder):
        box(x - 84, y - 84, x + 84, y + 104, 14, fill=c["surface-2"], outline=c["surface-4"], width=SCALE)
        box(x - 74, y + 72, x + 74, y + 96, 12, fill=c["plate"])

    # The arrow in the accent, from the program to Applications.
    y, left, right = app[1], app[0] + 108, folder[0] - 108
    box(left, y - 2, right - 14, y + 2, 2, fill=c["accent"])
    draw.polygon([(px * SCALE, py * SCALE) for px, py in ((right - 18, y - 11), (right, y), (right - 18, y + 11))], fill=c["accent"])

    # The window's title bar is a part of its height and hides the picture's foot.
    text(h - 60, facts["copyright"], font(11, 400), c["muted"])
    # Every Mac of today has a Retina screen: dmgbuild joins the pair into one picture. Tauri's own
    # .dmg takes the first alone.
    for scale, path in ((1, Path(out)), (2, Path(out).with_name(f"{Path(out).stem}@2x.png"))):
        image.resize((w * scale, h * scale), Image.Resampling.LANCZOS).save(path, optimize=True)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
