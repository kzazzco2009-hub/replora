"""A scan's page as a JPEG for the review screen (P16.4), with nothing but its pixels (S-43)."""

import io

from PIL import Image

MAX_SIDE = 2000


def page_jpeg(image: Image.Image) -> bytes:
    """The page with its longer side at most `MAX_SIDE`.

    `info` is emptied because Pillow writes a photo's comment back even without its EXIF.
    """
    page = image if image.mode == "RGB" else image.convert("RGB")
    page.info = {}
    page.thumbnail((MAX_SIDE, MAX_SIDE))
    buffer = io.BytesIO()
    page.save(buffer, "JPEG", quality=85)
    return buffer.getvalue()
