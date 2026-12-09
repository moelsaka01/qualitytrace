"""YouTube thumbnail (1280x720 PNG) for the demo video, in the video's own style.

Usage: python thumbnail.py  ->  video/thumbnail.png
"""
from PIL import Image, ImageDraw, ImageFilter

from build import AMBER, BLUE, HERE, MUTED, SHOTS, WHITE, F, gradient_bg, logo, rounded_mask

RED = (235, 87, 87)


def fit(text, weight, max_w, start):
    size = start
    while F(size, weight).getlength(text) > max_w and size > 20:
        size -= 2
    return F(size, weight)


def main():
    img = gradient_bg().convert("RGBA")
    d = ImageDraw.Draw(img)

    # right: the recurrence panel, the moment the repeat is caught
    shot = Image.open(SHOTS / "owiyrg.jpg").convert("RGB")
    w, h = shot.size
    crop = shot.crop((int(0.0 * w), int(0.3 * h), int(0.62 * w), int(0.92 * h)))
    cw = 610
    crop = crop.resize((cw, int(crop.height * cw / crop.width)), Image.LANCZOS)
    cd = ImageDraw.Draw(crop)
    # amber ring around the "Recurring failure" banner (hl box, mapped into the crop)
    sx, sy = cw / (0.62 * w), crop.height / (0.62 * h)
    hb = [0.025 * w * sx, (0.375 - 0.3) * h * sy, 0.6 * w * sx, (0.49 - 0.3) * h * sy]
    cd.rounded_rectangle(hb, 10, outline=AMBER, width=6)
    card = Image.new("RGBA", crop.size)
    card.paste(crop, (0, 0), rounded_mask(crop.size, 18))
    card = card.rotate(-3, resample=Image.BICUBIC, expand=True)
    shadow = Image.new("RGBA", card.size, (0, 0, 0, 0))
    shadow.putalpha(card.getchannel("A").point(lambda a: int(a * 0.55)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(18))
    cx, cy = 632, 160
    img.alpha_composite(shadow, (cx + 14, cy + 20))
    img.alpha_composite(card, (cx, cy))

    # badge over the card
    badge, bf = "4 REPEATS FOUND", F(34, "bold")
    bw = bf.getlength(badge) + 56
    bx, by = 1240 - bw, 92
    d.rounded_rectangle([bx, by, bx + bw, by + 62], 31, fill=RED)
    d.text((bx + 28, by + 9), badge, font=bf, fill=WHITE)

    # left: brand, headline, promise
    logo(d, 60, 52, 58)
    d.text((134, 56), "QualityTrace", font=F(40, "semibold"), fill=WHITE)
    left_w = 560
    h1 = fit("SAME DEFECT.", "bold", left_w, 100)
    h2 = fit("4TH TIME.", "bold", left_w, 120)
    d.text((56, 168), "SAME DEFECT.", font=h1, fill=WHITE)
    d.text((56, 270), "4TH TIME.", font=h2, fill=AMBER)
    sub = fit("An AI agent caught it first.", "semibold", left_w, 46)
    d.text((60, 430), "An AI agent caught it first.", font=sub, fill=WHITE)

    # bottom chips
    x, y = 60, 600
    for label, col in (("Jira", BLUE), ("Confluence", BLUE), ("Rovo agent", AMBER), ("8D / CAPA", MUTED)):
        f = F(26, "semibold")
        cwid = f.getlength(label) + 36
        d.rounded_rectangle([x, y, x + cwid, y + 50], 25, outline=col, width=3)
        d.text((x + 18, y + 8), label, font=f, fill=col)
        x += cwid + 14

    out = HERE / "thumbnail.png"
    img.convert("RGB").save(out, optimize=True)
    print(out, round(out.stat().st_size / 1024), "KB")


if __name__ == "__main__":
    main()
