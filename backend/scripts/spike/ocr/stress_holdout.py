"""D6 stress set: new pages (another seed) degraded like phone photos and photocopies.

Reuses the spike's page generator and replaces only `degrade` with a harsher one:
skew up to 4 degrees, a perspective tilt, uneven lighting, low contrast, blur, noise, JPEG 45-75.

    uv run --with arabic-reshaper --with python-bidi \
        python scripts/spike/ocr/stress_holdout.py OUT [N]
"""

import math
import random
import sys
from io import BytesIO
from pathlib import Path

import make_holdout as h
import numpy as np
from PIL import Image, ImageFilter


def perspective(image: Image.Image, rng: random.Random) -> Image.Image:
    w, ht = image.size
    d = [rng.uniform(0, 0.03) * w for _ in range(4)]
    quad = (d[0], d[1], d[2], ht - d[3], w - d[0], ht - d[2], w - d[3], d[1])
    return image.transform(image.size, Image.Transform.QUAD, quad, fillcolor=255)


def lighting(image: Image.Image, rng: random.Random) -> Image.Image:
    """A smooth shadow across the page, darkest on one side (a lamp or window to the other)."""
    w, ht = image.size
    angle, depth = rng.uniform(0, 2 * math.pi), rng.uniform(0.25, 0.45)
    y, x = np.mgrid[0:ht, 0:w]
    ramp = (x / w - 0.5) * math.cos(angle) + (y / ht - 0.5) * math.sin(angle) + 0.5
    shade = 1 - depth * np.clip(ramp, 0, 1)
    return Image.fromarray((np.asarray(image, float) * shade).astype(np.uint8))


def degrade(image: Image.Image, rng: random.Random) -> bytes:
    image = image.convert("L").rotate(rng.uniform(-4, 4), expand=False, fillcolor=255)
    image = perspective(image, rng)
    image = lighting(image, rng)
    low, high = rng.randint(30, 70), rng.randint(185, 230)  # photocopy: grey paper, grey ink
    image = image.point(lambda v: low + v * (high - low) // 255)
    image = image.filter(ImageFilter.GaussianBlur(rng.uniform(0.5, 1.5)))
    image = Image.blend(image, Image.effect_noise(image.size, rng.uniform(10, 25)), 0.10)
    out = BytesIO()
    image.save(out, "JPEG", quality=rng.randint(45, 75))
    return out.getvalue()


h.degrade = degrade
h.random.Random = lambda _seed, _r=random.Random: _r(2026_12_08)  # new pages, not the spike's
h.main(Path(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 40)
