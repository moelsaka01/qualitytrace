"""Devpost gallery images (1500x1000, 3:2): a headline plus the matching app screenshot.

Usage: python gallery.py  ->  video/gallery/NN-name.png
"""
from PIL import Image, ImageDraw, ImageFilter

from build import AMBER, HERE, MUTED, SHOTS, WHITE, F, gradient_bg, logo, rounded_mask

GW, GH = 1500, 1000
SLIDES = [
    # (file, screenshot, crop box as fractions, amber ring as fractions or None, headline, subline)
    ("01-recurrence", "owiyrg", (0.0, 0.3, 0.62, 0.92), (0.025, 0.375, 0.6, 0.49),
     "Repeat defects found automatically", "The Jira panel ranks similar past incidents and suggests the FMEA occurrence rating"),
    ("02-agent-evidence", "f5d5cu", (0.3, 0.0, 1.0, 0.75), (0.625, 0.505, 0.995, 0.665),
     "A Rovo agent that brings evidence", "The Quality Investigator links the new defect to an ignored over-torque alarm"),
    ("03-risk", "kf7buq", (0.3, 0.0, 1.0, 0.75), (0.625, 0.35, 0.86, 0.45),
     "Risk scored, after you confirm", "FMEA RPN 240, High priority, saved to the 8D record on the issue"),
    ("04-root-cause", "qqd7gp", (0.3, 0.0, 1.0, 0.85), None,
     "5 Whys to a systemic root cause", "A missing poka-yoke interlock, not just “operator error”, plus the escape point"),
    ("05-actions", "55aaz0", (0.0, 0.0, 1.0, 1.0), None,
     "Corrective actions as linked Jira tasks", "Containment, corrective and preventive, and they never count as repeats"),
    ("06-report", "35x4lz", (0.0, 0.0, 1.0, 1.0), None,
     "The full 8D report in Confluence", "Every discipline, the risk table, past incidents and actions linked to Jira"),
]


def slide(name, shot_id, box, ring, head, sub):
    img = gradient_bg().resize((GW, GH), Image.LANCZOS).convert("RGBA")
    d = ImageDraw.Draw(img)
    logo(d, 70, 56, 52)
    d.text((136, 58), "QualityTrace", font=F(36, "semibold"), fill=WHITE)
    d.text((70, 150), head, font=F(62, "bold"), fill=WHITE)
    d.text((72, 236), sub, font=F(30), fill=MUTED)

    shot = Image.open(SHOTS / f"{shot_id}.jpg").convert("RGB")
    w, h = shot.size
    x0, y0, x1, y1 = box
    crop = shot.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))
    max_w, max_h = 1360, 640
    k = min(max_w / crop.width, max_h / crop.height)
    crop = crop.resize((int(crop.width * k), int(crop.height * k)), Image.LANCZOS)
    if ring:
        rx0, ry0, rx1, ry1 = ring
        sx, sy = crop.width / ((x1 - x0) * w), crop.height / ((y1 - y0) * h)
        ImageDraw.Draw(crop).rounded_rectangle(
            [(rx0 - x0) * w * sx, (ry0 - y0) * h * sy, (rx1 - x0) * w * sx, (ry1 - y0) * h * sy], 10, outline=AMBER, width=6)
    card = Image.new("RGBA", crop.size)
    card.paste(crop, (0, 0), rounded_mask(crop.size, 18))
    shadow = Image.new("RGBA", card.size, (0, 0, 0, 0))
    shadow.putalpha(card.getchannel("A").point(lambda a: int(a * 0.5)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(16))
    cx, cy = (GW - card.width) // 2, 310 + (max_h - card.height) // 2
    img.alpha_composite(shadow, (cx + 10, cy + 16))
    img.alpha_composite(card, (cx, cy))
    out = HERE / "gallery" / f"{name}.png"
    img.convert("RGB").save(out, optimize=True)
    return out


def main():
    (HERE / "gallery").mkdir(exist_ok=True)
    for s in SLIDES:
        out = slide(*s)
        print(out.name, round(out.stat().st_size / 1024), "KB")


if __name__ == "__main__":
    main()
