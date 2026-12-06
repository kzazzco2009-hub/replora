"""D6 spike: a synthetic holdout set of printed Arabic and English pages, with ground truth.

Each page is an invoice-like sheet (titles, key-value lines, a small table) rendered at about
200 dpi in a common Windows font, then degraded like a scan: slight rotation, blur, noise, JPEG.
A proxy for real scans; real samples replace it before the thresholds are final.

    uv run --with arabic-reshaper --with python-bidi \
        python scripts/spike/ocr/make_holdout.py OUT [N]
"""

import json
import random
import sys
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, features

FONTS = Path("C:/Windows/Fonts")
AR_FONTS = ["arial.ttf", "tahoma.ttf", "times.ttf", "segoeui.ttf", "trado.ttf"]
EN_FONTS = ["arial.ttf", "tahoma.ttf", "times.ttf", "segoeui.ttf", "calibri.ttf"]
WIDTH, HEIGHT, MARGIN = 1654, 2339, 120  # A4 at 200 dpi

AR = {
    "title": ["فاتورة ضريبية", "إيصال استلام", "كشف حساب", "أمر شراء", "إشعار دائن"],
    "keys": ["رقم الفاتورة", "التاريخ", "اسم العميل", "المدينة", "طريقة الدفع", "رقم الهاتف"],
    "names": ["شركة النور للتجارة", "مؤسسة الأمل", "محمد عبد الله", "سارة حسن", "مكتب الفجر"],
    "cities": ["القاهرة", "الإسكندرية", "الجيزة", "المنصورة", "أسيوط", "طنطا"],
    "pay": ["نقدا", "تحويل بنكي", "بطاقة ائتمان", "شيك"],
    "items": ["ورق طباعة", "أحبار ملونة", "كرسي مكتب", "جهاز حاسوب", "خدمة صيانة", "شحن"],
    "head": ["الصنف", "الكمية", "السعر", "الإجمالي"],
    "total": "الإجمالي المستحق",
}
EN = {
    "title": ["Tax Invoice", "Payment Receipt", "Account Statement", "Purchase Order"],
    "keys": ["Invoice No", "Date", "Customer", "City", "Payment Method", "Phone"],
    "names": ["Nour Trading Co", "Amal Foundation", "Mohamed Abdallah", "Sara Hassan"],
    "cities": ["Cairo", "Alexandria", "Giza", "Mansoura", "Assiut", "Tanta"],
    "pay": ["Cash", "Bank Transfer", "Credit Card", "Cheque"],
    "items": ["Printing Paper", "Color Ink", "Office Chair", "Desktop Computer", "Maintenance"],
    "head": ["Item", "Qty", "Price", "Total"],
    "total": "Total Due",
}


def page_lines(words: dict, rng: random.Random) -> list[list[str]]:
    """The page as lines of cells (one cell for plain lines), in logical order."""
    values = [
        str(rng.randint(1000, 99999)),
        f"2026-{rng.randint(1, 12):02d}-{rng.randint(1, 28):02d}",
        rng.choice(words["names"]),
        rng.choice(words["cities"]),
        rng.choice(words["pay"]),
        f"01{rng.randint(0, 2)}{rng.randint(10000000, 99999999)}",
    ]
    lines = [[rng.choice(words["title"])]]
    lines += [[f"{key}: {value}"] for key, value in zip(words["keys"], values, strict=True)]
    lines.append(words["head"])
    total = 0
    for _ in range(rng.randint(4, 8)):
        qty, price = rng.randint(1, 20), rng.randint(5, 900)
        total += qty * price
        lines.append([rng.choice(words["items"]), str(qty), f"{price}.00", f"{qty * price}.00"])
    lines.append([f"{words['total']}: {total}.00"])
    return lines


def shaped(text: str, arabic: bool) -> str:
    """Arabic needs shaping and visual order without raqm; the truth keeps logical order."""
    if not arabic or features.check("raqm"):
        return text
    import arabic_reshaper
    from bidi.algorithm import get_display

    return get_display(arabic_reshaper.reshape(text))


def render(
    lines: list[list[str]], font_path: Path, arabic: bool, rng: random.Random
) -> Image.Image:
    image = Image.new("L", (WIDTH, HEIGHT), 255)
    draw = ImageDraw.Draw(image)
    size = rng.randint(30, 40)
    font = ImageFont.truetype(str(font_path), size)
    kwargs = {"direction": "rtl", "language": "ar"} if arabic and features.check("raqm") else {}
    y = MARGIN
    for cells in lines:
        column = (WIDTH - 2 * MARGIN) / len(cells)
        for i, cell in enumerate(cells):
            text = shaped(cell, arabic)
            width = draw.textlength(text, font=font, **kwargs)
            slot = (len(cells) - 1 - i) if arabic else i  # Arabic tables read right to left
            x = MARGIN + slot * column
            if arabic:
                x += column - width
            draw.text((x, y), text, font=font, fill=0, **kwargs)
        y += int(size * 1.9)
    return image


def degrade(image: Image.Image, rng: random.Random) -> bytes:
    image = image.rotate(rng.uniform(-1.5, 1.5), expand=False, fillcolor=255)
    image = image.filter(ImageFilter.GaussianBlur(rng.uniform(0.3, 1.0)))
    noise = Image.effect_noise(image.size, rng.uniform(6, 14))
    image = Image.blend(image, noise, 0.08)
    out = BytesIO()
    image.save(out, "JPEG", quality=rng.randint(60, 85))
    return out.getvalue()


def main(out: Path, per_language: int) -> None:
    rng = random.Random(6)  # noqa: S311 (seeded test data, not security)
    out.mkdir(parents=True, exist_ok=True)
    truth = {}
    for lang, words, fonts in (("ar", AR, AR_FONTS), ("en", EN, EN_FONTS)):
        for n in range(per_language):
            lines = page_lines(words, rng)
            font = FONTS / fonts[n % len(fonts)]
            name = f"{lang}_{n:02d}.jpg"
            (out / name).write_bytes(degrade(render(lines, font, lang == "ar", rng), rng))
            truth[name] = {"lang": lang, "font": font.name, "lines": [" ".join(c) for c in lines]}
    (out / "truth.json").write_text(json.dumps(truth, ensure_ascii=False, indent=1), "utf-8")
    print(f"{len(truth)} pages in {out}; raqm={features.check('raqm')}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 40)
