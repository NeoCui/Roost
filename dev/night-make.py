# Makes the pictures in public/night: cuts the galaxy out of dev/galaxy.webp and draws the stars behind it. Needs Pillow and numpy.
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'public' / 'night'
SIZE = 1024  # the galaxy is square
W, H = 2048, 1536  # the iPad's screen


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def galaxy():
    source = Image.open(HERE / 'galaxy.webp').convert('RGB')
    # It turns around its core, so the core has to be exactly in the middle.
    light = np.asarray(source.convert('L').filter(ImageFilter.GaussianBlur(6))).astype(float)
    light = np.clip(light - light.max() * 0.85, 0, None)
    y, x = np.mgrid[0:light.shape[0], 0:light.shape[1]]
    cx, cy = (light * x).sum() / light.sum() + 0.5, (light * y).sum() / light.sum() + 0.5
    half = min(cx, cy, source.width - cx, source.height - cy)
    image = source.resize((SIZE, SIZE), Image.LANCZOS, box=(cx - half, cy - half, cx + half, cy + half))
    rgb = np.asarray(image).astype(float) / 255
    y, x = np.mgrid[0:SIZE, 0:SIZE] + 0.5
    far = np.hypot(x - SIZE / 2, y - SIZE / 2) / (SIZE / 2)
    rgb *= (1 - smooth(0.84, 0.99, far))[..., None]
    # Black becomes see-through, so the stars behind it show between the arms.
    alpha = np.clip(rgb.max(2) * 1.15 - 0.02, 0, 1)
    color = np.where(alpha[..., None] > 0.004, rgb / np.maximum(alpha, 0.004)[..., None], 0)
    data = np.dstack([np.clip(color, 0, 1), alpha])
    return Image.fromarray((data * 255).round().astype(np.uint8), 'RGBA')


def stars():
    rng = np.random.default_rng(8)
    y, x = np.mgrid[0:H, 0:W].astype(float)
    far = np.hypot((x - W / 2) / (W * 0.62), (y - H * 0.4) / (H * 0.75))
    sky = np.array([1.5, 3, 10]) + np.array([5, 12, 32]) * (1 - smooth(0, 1, far))[..., None]
    for _ in range(2600):
        light = min(1, 0.07 * rng.random() ** -0.62)
        size = 0.75 + 0.9 * light
        sx, sy = rng.random() * W, rng.random() * H
        if sy > H * 0.74:
            light *= 0.5  # the clock is there
        tone = np.array([[255, 255, 255], [190, 212, 255], [160, 195, 255], [255, 214, 165]][rng.choice(4, p=[0.45, 0.3, 0.13, 0.12])])
        r = 6
        x0, y0 = max(0, int(sx) - r), max(0, int(sy) - r)
        part = np.s_[y0:int(sy) + r, x0:int(sx) + r]
        glow = np.exp(-((x[part] - sx) ** 2 + (y[part] - sy) ** 2) / (2 * size**2))
        sky[part] += (glow * light)[..., None] * tone * 0.8
    return Image.fromarray(np.clip(sky, 0, 255).round().astype(np.uint8))


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    galaxy().save(OUT / 'galaxy.webp', quality=72, alpha_quality=60, method=6)
    stars().save(OUT / 'stars.webp', quality=80, method=6)
