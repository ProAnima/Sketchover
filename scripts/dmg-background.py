"""Фон окна образа .dmg для macOS (src-tauri/installer/dmg-background.png) на токенах ProAnima Brand.

    python scripts/dmg-background.py

Окно 660×400 из tauri.conf.json: программа в (180, 210), «Программы» в (480, 210). Слова, которые
пришлось бы переводить, на картинку не попадают: имя, «by ProAnima», стрелка и копирайт.
Подписи под значками Finder рисует сам — чёрным в светлой теме и белым в тёмной, — поэтому под
ними плашки цвета --pa-dim: на нём оба цвета дают контраст около 4,5:1.
Нужен Pillow (как и скриптам проверки smoke-*.py). Цвета и шрифты — из src/brand.
"""

import json
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "src" / "brand"
CONF = json.loads((ROOT / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))
OUT = ROOT / "src-tauri" / "installer" / "dmg-background.png"
SCALE = 4  # рисуем крупнее и уменьшаем: ровные края без своего сглаживания


def tokens():
    css = (BRAND / "proanima.css").read_text(encoding="utf-8")
    root = css[css.index(":root {") : css.index("}", css.index(":root {"))]
    found = dict(re.findall(r"(--pa-[\w-]+):\s*(#[0-9A-Fa-f]{6})", root))
    product = re.search(r'\[data-product="sketchover"\] \{[^}]*--pa-accent-dark: (#[0-9A-Fa-f]{6})', css)
    found["--pa-accent"] = product.group(1)
    return found


def rgb(hex_color, alpha=255):
    return tuple(int(hex_color[i : i + 2], 16) for i in (1, 3, 5)) + (alpha,)


def main():
    t = tokens()
    dmg = CONF["bundle"]["macOS"]["dmg"]
    w, h = dmg["windowSize"]["width"], dmg["windowSize"]["height"]
    app = (dmg["appPosition"]["x"], dmg["appPosition"]["y"])
    apps = (dmg["applicationFolderPosition"]["x"], dmg["applicationFolderPosition"]["y"])
    copyright_line = CONF["bundle"]["copyright"]
    s = SCALE

    image = Image.new("RGBA", (w * s, h * s), rgb(t["--pa-surface-1"]))
    # Мягкое свечение акцента сверху, как в окне установщика для Windows.
    glow = Image.new("RGBA", image.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((-120 * s, -260 * s, 420 * s, 200 * s), fill=rgb(t["--pa-accent"], 46))
    image = Image.alpha_composite(image, glow.filter(ImageFilter.GaussianBlur(90 * s)))
    draw = ImageDraw.Draw(image)

    sora = BRAND / "fonts" / "Sora.ttf"
    inter = BRAND / "fonts" / "Inter.ttf"

    def font(path, size, weight):
        f = ImageFont.truetype(str(path), size * s)
        try:
            f.set_variation_by_axes([weight])
        except OSError:
            pass
        return f

    def text(y, line, f, color):
        box = draw.textbbox((0, 0), line, font=f)
        draw.text(((w * s - (box[2] - box[0])) / 2 - box[0], y * s), line, font=f, fill=color)

    text(44, CONF["productName"], font(sora, 30, 600), rgb(t["--pa-ink"]))
    text(86, "by ProAnima", font(inter, 13, 500), rgb(t["--pa-muted"]))

    # Места под значки (значок 128 pt) и плашки под подписи.
    for x, y in (app, apps):
        draw.rounded_rectangle(((x - 84) * s, (y - 84) * s, (x + 84) * s, (y + 64) * s), 18 * s, fill=rgb(t["--pa-surface-3"]))
        draw.rounded_rectangle(((x - 74) * s, (y + 68) * s, (x + 74) * s, (y + 96) * s), 8 * s, fill=rgb(t["--pa-dim"]))

    # Стрелка акцента от программы к «Программам».
    y = app[1] - 10
    left, right = app[0] + 104, apps[0] - 104
    draw.rounded_rectangle((left * s, (y - 2) * s, (right - 14) * s, (y + 2) * s), 2 * s, fill=rgb(t["--pa-accent"]))
    draw.polygon([((right - 18) * s, (y - 11) * s), (right * s, y * s), ((right - 18) * s, (y + 11) * s)], fill=rgb(t["--pa-accent"]))

    text(h - 34, copyright_line, font(inter, 11, 400), rgb(t["--pa-muted"]))

    image.convert("RGB").resize((w, h), Image.LANCZOS).save(OUT, optimize=True)
    print(f"{OUT.relative_to(ROOT)}: {w}x{h}")


if __name__ == "__main__":
    main()
