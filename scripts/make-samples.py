"""Generate 3 clearly-fake sample bill images for BillScope Round 1 testing.

All data is invented. Every image carries a SAMPLE watermark so it can never
be mistaken for a real bill. Run: python3 scripts/make-samples.py
"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "samples")

W, H = 760, 980
BG = (255, 255, 255)
INK = (30, 30, 30)
MUTED = (110, 110, 110)
ACCENT = (18, 90, 160)
RED = (178, 34, 34)


def font(size, bold=False):
    for path in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def base(title, subtitle):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 110], fill=ACCENT)
    d.text((36, 26), title, fill=(255, 255, 255), font=font(34, bold=True))
    d.text((36, 68), subtitle, fill=(210, 225, 240), font=font(18))
    # SAMPLE watermark, diagonal
    wm = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    wd = ImageDraw.Draw(wm)
    wd.text((150, 470), "SAMPLE — NOT A REAL BILL", fill=(178, 34, 34, 70),
            font=font(34, bold=True))
    img = Image.alpha_composite(img.convert("RGBA"), wm).convert("RGB")
    d = ImageDraw.Draw(img)
    return img, d


def line(d, y, label, value, bold_value=False):
    d.text((36, y), label, fill=MUTED, font=font(19))
    d.text((W - 36 - d.textlength(value, font=font(20, bold_value)), y),
           value, fill=INK, font=font(20, bold_value))
    d.line([(36, y + 34), (W - 36, y + 34)], fill=(225, 225, 225), width=1)
    return y + 52


def due_block(d, y, label, date, amount):
    d.rectangle([36, y, W - 36, y + 110], outline=RED, width=3)
    d.text((56, y + 16), label, fill=RED, font=font(19, bold=True))
    d.text((56, y + 46), f"Due date: {date}", fill=INK, font=font(24, bold=True))
    d.text((56, y + 76), f"Amount due: {amount}", fill=INK, font=font(24, bold=True))
    return y + 140


def bill_1():
    img, d = base("BrightVolt Energy", "Electricity Bill — Statement")
    y = 150
    y = line(d, y, "Customer", "Alex Morgan")
    y = line(d, y, "Account No.", "BV-8841207")
    y = line(d, y, "Service address", "12 Maple Street, Springfield")
    y = line(d, y, "Billing period", "1 Nov – 30 Nov 2026")
    y = line(d, y, "Usage", "412 kWh")
    y = line(d, y, "Energy charge", "$68.40")
    y = line(d, y, "Service fee", "$12.00")
    y = line(d, y, "Tax", "$6.00")
    y += 10
    y = due_block(d, y, "PAYMENT DUE", "15 December 2026", "$86.40")
    d.text((36, y + 10), "Pay online, by bank transfer, or at any BrightVolt office.",
           fill=MUTED, font=font(17))
    img.save(os.path.join(OUT, "bill-electric.png"))


def bill_2():
    img, d = base("MetroFiber", "Internet Bill — Monthly Statement")
    y = 150
    y = line(d, y, "Customer", "Alex Morgan")
    y = line(d, y, "Account No.", "MF-5520913")
    y = line(d, y, "Plan", "Fiber 500 Mbps")
    y = line(d, y, "Billing period", "1 Dec – 31 Dec 2026")
    y = line(d, y, "Monthly plan fee", "$49.99")
    y = line(d, y, "Equipment rental", "$0.00")
    y = line(d, y, "Discount", "-$0.00")
    y += 10
    y = due_block(d, y, "PAYMENT DUE", "20 December 2026", "$49.99")
    d.text((36, y + 10), "Auto-pay is off. Pay before the due date to avoid late fees.",
           fill=MUTED, font=font(17))
    img.save(os.path.join(OUT, "bill-internet.png"))


def bill_3():
    img, d = base("Harbor View Apartments", "Rent Receipt — December 2026")
    y = 150
    y = line(d, y, "Tenant", "Alex Morgan")
    y = line(d, y, "Unit", "Apt 4B, 88 Harbor Road")
    y = line(d, y, "Lease", "Jan 2026 – Dec 2026")
    y = line(d, y, "Monthly rent", "$1,250.00")
    y = line(d, y, "Parking", "$0.00")
    y = line(d, y, "Late fee", "$0.00")
    y += 10
    y = due_block(d, y, "RENT DUE", "5 December 2026", "$1,250.00")
    d.text((36, y + 10), "Pay to Harbor View Property Management, ref HV-4B-1226.",
           fill=MUTED, font=font(17))
    img.save(os.path.join(OUT, "bill-rent.png"))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    bill_1()
    bill_2()
    bill_3()
    print("wrote 3 sample bills to", OUT)
