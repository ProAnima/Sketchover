"""Фон окна образа .dmg для macOS (src-tauri/installer/dmg-background.png) по ProAnima Brand.

    python scripts/dmg-background.py [путь к proanima-brand]   (по умолчанию ../proanima-brand)

Тот же вид, что у окна установщика для Windows: цвета и шрифт Inter из src/brand, тон и свет
семейства продукта — icon.families бренда. Размер окна и места значков — из tauri.conf.json.
Слова, которые пришлось бы переводить, на картинку не попадают.
Подписи под значками Finder рисует сам — чёрным в светлой теме и белым в тёмной, — поэтому под
ними плашки цвета --pa-dim: на нём оба цвета дают контраст около 4,5:1.
Нужен Pillow (как и скриптам проверки smoke-*.py).
"""

import json
import re
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "src" / "brand"
BRAND = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "proanima-brand"
OUT = ROOT / "src-tauri" / "installer" / "dmg-background.png"
PRODUCT = "sketchover"
SCALE = 4  # рисуем крупнее и уменьшаем: ровные края без своего сглаживания


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def colors():
    css = (ASSETS / "proanima.css").read_text(encoding="utf-8")
    root = css[css.index(":root {") : css.index("}", css.index(":root {"))]
    found = dict(re.findall(r"--pa-([\w-]+):\s*(#[0-9A-Fa-f]{6})", root))
    product = re.search(rf'\[data-product="{PRODUCT}"\] \{{[^}}]*--pa-accent-dark: (#[0-9A-Fa-f]{{6}})', css)
    found["accent"] = product.group(1)
    return found


def family():
    """Тон и свет семейства продукта: на его иконке, в окне установщика и здесь."""
    tokens = read_json(BRAND / "tokens" / "tokens.json")
    families = tokens["icon"]["families"]
    return families[families["of"][tokens["products"][PRODUCT]["line"]]]


def font(size, weight):
    face = ImageFont.truetype(str(ASSETS / "fonts" / "Inter.ttf"), size * SCALE)
    # У Inter две оси: оптический размер и толщина.
    face.set_variation_by_axes([min(max(size, 14), 32), weight])
    return face


def tinted(image, color, mask):
    image.paste(Image.new("RGB", image.size, color), (0, 0), mask)


def backdrop(size, canvas, accent, look):
    """Как backdrop() в setup/src/wizard.rs: тон сверху вниз и круг света за именем."""
    w, h = size
    image = Image.new("RGB", (w * SCALE, h * SCALE), canvas)
    fade = Image.linear_gradient("L").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    strength = look["tint"] * 70 / 255
    tone = Image.new("L", image.size, 0)
    tone.paste(fade.resize((w * SCALE, 330 * SCALE)).point(lambda v: round(v * strength)), (0, 0))
    tinted(image, accent, tone)
    radius = round(700 * look["glow_r"]) * SCALE
    light = ImageChops.invert(Image.radial_gradient("L")).resize((radius * 2, radius * 2))
    # radial_gradient доходит до 255 в углах; край круга — на 1/√2 от этого.
    edge = 255 * (1 - 2**-0.5)
    strength = look["glow"] * 110 / 255
    light = light.point(lambda v: round(max(0, (v - edge) / (255 - edge)) * 255 * strength))
    spot = Image.new("L", image.size, 0)
    spot.paste(light, (image.width // 2 - radius, 60 * SCALE - radius))
    tinted(image, accent, spot)
    return image


def main():
    conf = read_json(ROOT / "src-tauri" / "tauri.conf.json")
    dmg = conf["bundle"]["macOS"]["dmg"]
    size = w, h = dmg["windowSize"]["width"], dmg["windowSize"]["height"]
    app = dmg["appPosition"]["x"], dmg["appPosition"]["y"]
    folder = dmg["applicationFolderPosition"]["x"], dmg["applicationFolderPosition"]["y"]
    c = colors()

    image = backdrop(size, c["canvas"], c["accent"], family())
    draw = ImageDraw.Draw(image)

    def box(left, top, right, bottom, radius, **paint):
        draw.rounded_rectangle([v * SCALE for v in (left, top, right, bottom)], radius * SCALE, **paint)

    def text(y, line, face, color):
        draw.text((w * SCALE / 2, y * SCALE), line, font=face, fill=color, anchor="mm")

    text(52, conf["productName"], font(30, 600), c["ink"])
    text(82, "by ProAnima", font(13, 400), c["muted"])

    # Карточки под значки (128 pt) и плашки под подписи.
    for x, y in (app, folder):
        box(x - 84, y - 84, x + 84, y + 104, 14, fill=c["surface-2"], outline=c["surface-4"], width=SCALE)
        box(x - 74, y + 72, x + 74, y + 96, 12, fill=c["dim"])

    # Стрелка акцента от программы к «Программам».
    y, left, right = app[1], app[0] + 108, folder[0] - 108
    box(left, y - 2, right - 14, y + 2, 2, fill=c["accent"])
    draw.polygon([(px * SCALE, py * SCALE) for px, py in ((right - 18, y - 11), (right, y), (right - 18, y + 11))], fill=c["accent"])

    # Заголовок окна входит в его высоту и закрывает низ картинки: копирайт стоит выше.
    text(h - 60, conf["bundle"]["copyright"], font(11, 400), c["muted"])

    image.resize(size, Image.Resampling.LANCZOS).save(OUT, optimize=True)
    print(f"{OUT.relative_to(ROOT)}: {w}x{h}")


if __name__ == "__main__":
    main()
