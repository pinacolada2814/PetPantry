"""Draws the sample receipt the demo offers (public/images/demo-receipt.png).

The shop is invented. The lines are chosen against seedDemoData() in app.js:
two foods already in the demo pantry, one new food, and one line that is not
food. Run: python3 scripts/make_demo_receipt.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / 'public' / 'images' / 'demo-receipt.png'
W, PAD, STEP = 900, 50, 46
FONT = ImageFont.truetype('/System/Library/Fonts/Menlo.ttc', 27)

ROWS = [
    ('CORNER PET SUPPLY', None),
    ('SAMPLE RECEIPT', None),
    None,
    ('WELLNESS CORE TURKEY & CHICKEN PATE 5.5OZ', '17.94'),
    ('6 @ 2.99', ''),
    ('ORIJEN SIX FISH DRY CAT FOOD 4LB', '38.99'),
    ('FANCY FEAST CLASSIC PATE TENDER BEEF 3OZ', '13.08'),
    ('12 @ 1.09', ''),
    ('CAT LITTER UNSCENTED 20LB', '15.99'),
    None,
    ('SUBTOTAL', '86.00'),
    ('TAX', '7.74'),
    ('TOTAL', '93.74'),
]

img = Image.new('L', (W, PAD * 2 + STEP * len(ROWS)), 255)
draw = ImageDraw.Draw(img)
for i, row in enumerate(ROWS):
    if not row:
        continue
    text, price = row
    y = PAD + i * STEP
    if price is None:
        draw.text(((W - draw.textlength(text, FONT)) / 2, y), text, 0, FONT)
        continue
    draw.text((PAD, y), text, 0, FONT)
    draw.text((W - PAD - draw.textlength(price, FONT), y), price, 0, FONT)
img.save(OUT, optimize=True)
print(OUT, img.size)
