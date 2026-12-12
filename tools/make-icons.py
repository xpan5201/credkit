"""CredKit 图标生成：深蓝圆角底 + 白色锁孔环。

用法：python tools/make-icons.py
产物：icons/icon16.png icon32.png icon48.png icon128.png
"""
from pathlib import Path

from PIL import Image, ImageDraw

BLUE = (59, 108, 246, 255)
WHITE = (255, 255, 255, 255)
SIZES = (16, 32, 48, 128)


def make(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    r = max(2, round(size * 0.22))
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=r, fill=BLUE)

    cx = size / 2
    ring_r = size * 0.24
    ring_cy = size * 0.38
    d.ellipse((cx - ring_r, ring_cy - ring_r, cx + ring_r, ring_cy + ring_r), fill=WHITE)
    inner = ring_r * 0.44
    d.ellipse((cx - inner, ring_cy - inner, cx + inner, ring_cy + inner), fill=BLUE)

    stem_w = max(2, size * 0.11)
    top = ring_cy + ring_r * 0.7
    bottom = size * 0.84
    d.rounded_rectangle((cx - stem_w / 2, top, cx + stem_w / 2, bottom), radius=stem_w / 2, fill=WHITE)

    return img


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    out = root / "icons"
    out.mkdir(exist_ok=True)
    for s in SIZES:
        path = out / f"icon{s}.png"
        make(s).save(path, "PNG")
        print(f"wrote {path.relative_to(root)} ({s}x{s})")


if __name__ == "__main__":
    main()
