"""Render the QualityTrace demo video: animated cards, camera moves, spotlight, callouts,
speaker-tagged captions, a two-voice dialogue (build/NN.wav + NN.json from tts_kokoro.py) and a generated music bed.

Usage: python build.py [--no-music] [--preview 12.5,40,80]
Screenshots are read from shots/<id>.jpg. Needs Pillow, numpy and ffmpeg on PATH.
"""
import json
import math
import re
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
BUILD = HERE / "build"
SHOTS = HERE / "shots"
W, H, FPS, SR = 1280, 720, 30, 48000

# Layout: header strip, screen on the left, callout column on the right, captions at the bottom.
VX, VY, VW, VH = 40, 76, 880, 550
RX, RW = 952, 288
CAP_Y = 640

NAVY, NAVY2 = (9, 22, 40), (16, 46, 76)
WHITE, MUTED, DIM = (255, 255, 255), (184, 199, 217), (110, 130, 155)
AMBER, BLUE, GREEN = (255, 176, 32), (76, 154, 255), (54, 179, 126)
CHAPTERS = ["Detect", "Investigate", "Act", "Report"]
SPEAKERS = {"M": ("Maya", (255, 140, 150)), "S": ("Sam", (120, 190, 255))}

LEAD, TAIL = 0.25, 0.4          # silence before / after each narration line
CHAPTER_DUR = 1.45
MIN_SHOT, MIN_SHOT_ASK = 4.4, 5.0   # seconds on screen at least
VOICE_RMS = 0.11                    # target loudness of speech (about -19 dBFS)
ZOOM_START, ZOOM_END, ZMAX = 0.25, 1.45, 2.1

CAPTION_FIXES = [
    ("Quality Trace", "QualityTrace"), ("eight D", "8D"), ("Eight D", "8D"), ("F M E A", "FMEA"),
    ("R P N two hundred and forty", "RPN 240"), ("P N 4471 B", "PN-4471-B"), ("P N forty-four seventy-one B", "PN-4471-B"),
    ("lot twenty-three oh seven", "lot 2307"), ("five why", "5-Why"),
    ("poka yoke", "poka-yoke"), ("over torque", "over-torque"), ("signed in", "signed-in"),
    ("Severity eight, occurrence six, detection five", "Severity 8, occurrence 6, detection 5"),
    ("five of eight", "5 of 8"), ("station four", "station 4"), ("nine cracked", "9 cracked"),
    ("four similar", "4 similar"), ("Four similar", "4 similar"), ("Four repeats", "4 repeats"), ("Five of eight", "5 of 8"),
    ("Three Jira", "3 Jira"), ("twelve months", "12 months"), ("Three tasks", "3 tasks"),
]


def font(size, weight="regular"):
    names = {"regular": "segoeui.ttf", "semibold": "seguisb.ttf", "bold": "segoeuib.ttf"}
    path = Path("C:/Windows/Fonts") / names[weight]
    if not path.exists():
        path = Path("C:/Windows/Fonts/segoeui.ttf")
    return ImageFont.truetype(str(path), size)


_fonts = {}


def F(size, weight="regular"):
    if (size, weight) not in _fonts:
        _fonts[(size, weight)] = font(size, weight)
    return _fonts[(size, weight)]


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def ease(x):
    x = clamp(x)
    return 4 * x ** 3 if x < 0.5 else 1 - (-2 * x + 2) ** 3 / 2


def ease_out(x):
    x = clamp(x)
    return 1 - (1 - x) ** 3


def fade(col, u):
    """Colour faded from the background navy (u=0) to col (u=1)."""
    return tuple(int(c * u + NAVY[k] * (1 - u)) for k, c in enumerate(col))


def wrap(text, fnt, width):
    lines, line = [], ""
    for word in text.split():
        trial = f"{line} {word}".strip()
        if fnt.getlength(trial) <= width or not line:
            line = trial
        else:
            lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines


def centered(d, y, text, fnt, fill):
    d.text(((W - fnt.getlength(text)) / 2, y), text, font=fnt, fill=fill)


def caption(text):
    for a, b in CAPTION_FIXES:
        text = text.replace(a, b)
    return text


def caption_chunks(text, limit=105):
    sentences = [s for s in re.split(r"(?<=[.!?:])\s+", text) if s]
    chunks = []
    for s in sentences:
        if chunks and len(chunks[-1]) + 1 + len(s) <= limit:
            chunks[-1] += " " + s
        else:
            chunks.append(s)
    return chunks


def read_wav(path):
    with wave.open(str(path)) as w:
        assert w.getframerate() == SR and w.getnchannels() == 1
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768


# ---------- static layers ----------

def gradient_bg():
    y = np.linspace(0, 1, H)[:, None]
    x = np.linspace(0, 1, W)[None, :]
    t = np.clip(0.65 * y + 0.35 * x, 0, 1)
    img = np.zeros((H, W, 3), np.float32)
    for c in range(3):
        img[..., c] = NAVY[c] * (1 - t) + NAVY2[c] * t
    glow = np.exp(-(((x - 0.85) / 0.35) ** 2 + ((y - 0.1) / 0.45) ** 2))
    img += glow[..., None] * np.array([18, 40, 70], np.float32)
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius, fill=255)
    return m


def logo(draw, x, y, s):
    """Magnifier with a check mark: the QualityTrace mark."""
    draw.rounded_rectangle([x, y, x + s, y + s], radius=s * 0.24, fill=BLUE)
    r = s * 0.26
    cx, cy = x + s * 0.44, y + s * 0.44
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=WHITE, width=max(2, int(s * 0.08)))
    draw.line([cx + r * 0.7, cy + r * 0.7, x + s * 0.8, y + s * 0.8], fill=WHITE, width=max(2, int(s * 0.1)))
    draw.line([cx - r * 0.45, cy, cx - r * 0.1, cy + r * 0.35, cx + r * 0.5, cy - r * 0.35], fill=AMBER,
              width=max(2, int(s * 0.07)))


# ---------- timeline ----------

def build_timeline(segments):
    scenes, t, chapter, step = [], 0.0, 0, 0
    for i, seg in enumerate(segments):
        kind = seg.get("kind", "shot")
        speech = read_wav(BUILD / f"{i:02}.wav") if seg.get("talk") else None
        timings = json.loads((BUILD / f"{i:02}.json").read_text(encoding="utf-8")) if speech is not None else []
        if kind == "chapter":
            chapter = seg["n"]
            dur = CHAPTER_DUR
        else:
            dur = LEAD + len(speech) / SR + TAIL + (0.8 if kind in ("title", "end") else 0)
            if kind == "shot":   # leave time to read the spotlight and callout
                dur = max(dur, MIN_SHOT_ASK if seg.get("ask") else MIN_SHOT)
            if kind == "title":  # let the subtitle, badge and cast animate in
                dur = max(dur, 4.8)
        sc = dict(seg, kind=kind, start=t, dur=dur, chapter=chapter, speech=speech, timings=timings)
        if kind == "chapter":
            step = 0
        if kind == "shot":
            step += 1
            sc["step"] = step
            sc["image"] = Image.open(SHOTS / f"{seg['img']}.jpg").convert("RGB")
        if kind in ("shot", "stats", "title", "end"):
            # one caption per sentence group, timed inside each spoken line, tagged with the speaker
            sc["captions"] = []
            for line in timings:
                chunks = caption_chunks(caption(line["text"]))
                total = sum(len(c) for c in chunks)
                s0, span = t + LEAD + line["start"], line["end"] - line["start"]
                for c in chunks:
                    s1 = s0 + span * len(c) / total
                    sc["captions"].append((s0, s1 + 0.12, c, line["speaker"]))
                    s0 = s1
        scenes.append(sc)
        t += dur
    for sc in scenes:
        if sc["kind"] == "shot":
            sc["steps"] = sum(1 for o in scenes if o["kind"] == "shot" and o["chapter"] == sc["chapter"])
    return scenes, t


# ---------- camera ----------

def full_crop(img, va=VW / VH):
    sw, sh = img.size
    ch = min(sh, sw / va)
    cw = ch * va
    return ((sw - cw) / 2, (sh - ch) / 2, (sw + cw) / 2, (sh + ch) / 2)


def fit_box(img, cx, cy, cw, va=VW / VH):
    sw, sh = img.size
    ch = cw / va
    if cw > sw or ch > sh:
        return full_crop(img)
    cx = clamp(cx, cw / 2, sw - cw / 2)
    cy = clamp(cy, ch / 2, sh - ch / 2)
    return (cx - cw / 2, cy - ch / 2, cx + cw / 2, cy + ch / 2)


def crop_for(img, rect, va=VW / VH):
    sw, sh = img.size
    x0, y0, x1, y1 = rect[0] * sw, rect[1] * sh, rect[2] * sw, rect[3] * sh
    cw = max(x1 - x0, (y1 - y0) * va, sw / ZMAX)
    return fit_box(img, (x0 + x1) / 2, (y0 + y1) / 2, cw, va)


def widen(box, img, k):
    return fit_box(img, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, (box[2] - box[0]) * k)


def lerp_box(a, b, u):
    return tuple(a[i] + (b[i] - a[i]) * u for i in range(4))


# ---------- renderer ----------

class Renderer:
    def __init__(self, scenes, total):
        self.scenes, self.total = scenes, total
        self.bg = gradient_bg()
        self.vmask = rounded_mask((VW, VH), 14)
        shadow = Image.new("L", (W, H), 0)
        ImageDraw.Draw(shadow).rounded_rectangle([VX + 4, VY + 10, VX + VW + 4, VY + VH + 14], 16, fill=150)
        self.shadow = shadow.filter(ImageFilter.GaussianBlur(14))
        self.shot_bg = self.bg.copy()
        self.shot_bg.paste((0, 0, 0), (0, 0), self.shadow)

    def frame(self, t):
        sc = next(s for s in reversed(self.scenes) if s["start"] <= t)
        lt = t - sc["start"]
        if sc["kind"] == "shot":
            return self.shot(sc, lt, t)
        img = getattr(self, sc["kind"])(sc, lt)
        a = clamp(min(lt / 0.35, (sc["dur"] - lt) / 0.35))
        return Image.blend(self.bg, img, a)

    def header(self, d, chapter, t):
        logo(d, 40, 16, 26)
        d.text((76, 15), "QualityTrace", font=F(19, "semibold"), fill=WHITE)
        x = W - 40
        for n in range(len(CHAPTERS), 0, -1):
            label = f"{n}  {CHAPTERS[n - 1]}"
            x0 = x - F(15, "semibold").getlength(label) - 26
            if n == chapter:
                d.rounded_rectangle([x0, 14, x, 42], 14, fill=BLUE)
                col = WHITE
            else:
                d.rounded_rectangle([x0, 14, x, 42], 14, outline=(46, 72, 102), width=1)
                col = MUTED if n < chapter else DIM
            d.text((x0 + 13, 18), label, font=F(15, "semibold"), fill=col)
            x = x0 - 8
        d.rectangle([0, 56, W, 58], fill=(24, 44, 68))
        d.rectangle([0, 56, int(W * t / self.total), 58], fill=AMBER)

    def captions(self, d, sc, t):
        for s0, s1, text, speaker in sc.get("captions", []):
            if s0 <= t < s1:
                a = clamp(min((t - s0) / 0.12, (s1 - t) / 0.12))
                name, col = SPEAKERS[speaker]
                label = f"{name}  "
                lw = F(23, "bold").getlength(label)
                lines = wrap(text, F(23), 1100 - lw)[:2]
                y = CAP_Y + (0 if len(lines) == 2 else 14)
                for k, line in enumerate(lines):
                    width = F(23).getlength(line) + (lw if k == 0 else 0)
                    x = (W - width) / 2
                    if k == 0:
                        d.text((x, y), label, font=F(23, "bold"), fill=fade(col, a))
                        x += lw
                    d.text((x, y), line, font=F(23), fill=fade(WHITE, a))
                    y += 31

    # --- screenshot scenes ---
    def shot(self, sc, lt, t):
        img = self.shot_bg.copy()
        src = sc["image"]
        target = crop_for(src, sc["focus"])
        start = full_crop(src) if sc.get("from") == "full" else widen(target, src, 1.3)
        box = lerp_box(start, target, ease((lt - ZOOM_START) / (ZOOM_END - ZOOM_START)))
        drift = 1 - 0.035 * clamp((lt - ZOOM_END) / max(1.0, sc["dur"] - ZOOM_END))   # slow push-in
        cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
        hw, hh = (box[2] - box[0]) / 2 * drift, (box[3] - box[1]) / 2 * drift
        box = (cx - hw, cy - hh, cx + hw, cy + hh)
        view = src.resize((VW, VH), Image.LANCZOS, box=box)
        sw, sh = src.size

        def to_view(nx, ny):
            return ((nx * sw - box[0]) / (box[2] - box[0]) * VW, (ny * sh - box[1]) / (box[3] - box[1]) * VH)

        ha = ease_out((lt - ZOOM_END) / 0.45)
        if ha > 0 and "hl" in sc:
            x0, y0 = to_view(sc["hl"][0], sc["hl"][1])
            x1, y1 = to_view(sc["hl"][2], sc["hl"][3])
            rect = [x0 - 6, y0 - 6, x1 + 6, y1 + 6]
            hole = Image.new("L", (VW, VH), int(150 * ha))
            ImageDraw.Draw(hole).rounded_rectangle(rect, 10, fill=0)
            view.paste((6, 16, 30), (0, 0), hole)
            pulse = 0.5 + 0.5 * math.sin(lt * 4.2)
            ImageDraw.Draw(view).rounded_rectangle(rect, 10, outline=fade(AMBER, ha), width=int(3 + pulse * 1.5))

        if "click" in sc:
            px, py = to_view(*sc["click"])
            mt = (lt - 1.5) / 0.6
            if mt > 0:
                m = ease(mt)
                cx_, cy_ = px + 90 * (1 - m), py + 70 * (1 - m)
                ov = ImageDraw.Draw(view, "RGBA")
                rt = lt - 2.15
                if 0 < rt < 0.7:
                    r = 8 + 40 * ease_out(rt / 0.7)
                    ov.ellipse([px - r, py - r, px + r, py + r], outline=(255, 176, 32, int(255 * (1 - rt / 0.7))), width=4)
                arrow = [(0, 0), (0, 24), (6, 18), (11, 29), (15, 27), (10, 17), (18, 17)]
                pts = [(cx_ + ax, cy_ + ay) for ax, ay in arrow]
                ov.polygon([(x + 1.5, y + 2) for x, y in pts], fill=(0, 0, 0, 90))
                ov.polygon(pts, fill=WHITE, outline=(20, 20, 20))

        fa = clamp(lt / 0.3)
        if fa < 1:
            view = Image.blend(Image.new("RGB", (VW, VH), NAVY), view, fa)
        img.paste(view, (VX, VY), self.vmask)
        d = ImageDraw.Draw(img)
        d.rounded_rectangle([VX, VY, VX + VW, VY + VH], 14, outline=(52, 82, 116), width=1)
        self.header(d, sc["chapter"], t)
        self.callout(d, sc, lt)
        self.captions(d, sc, t)
        return img

    def callout(self, d, sc, lt):
        x, y = RX, VY + 8
        d.text((x, y), f"{CHAPTERS[sc['chapter'] - 1].upper()} \u00b7 {sc['step']} OF {sc['steps']}", font=F(15, "semibold"), fill=AMBER)
        y += 34
        if sc.get("ask"):
            ask = sc["ask"]
            n = int(clamp((lt - 0.15) * 30, 0, len(ask)))
            lines = wrap(ask, F(20), RW - 36)
            bh = 44 + 27 * len(lines)
            d.rounded_rectangle([x, y, x + RW, y + bh], 14, fill=(28, 58, 92))
            d.text((x + 16, y + 10), "ASKED IN ROVO", font=F(15, "semibold"), fill=MUTED)
            yy, left = y + 34, ask[:n]
            for line in lines:
                part, left = left[:len(line)], left[len(line):].lstrip()
                d.text((x + 16, yy), part, font=F(20), fill=WHITE)
                if part and len(part) < len(line) and not left:
                    cx = x + 16 + F(20).getlength(part) + 3
                    d.rectangle([cx, yy + 4, cx + 2, yy + 24], fill=AMBER)
                yy += 27
            y += bh + 22
        u = ease_out((lt - (0.9 if sc.get("ask") else 0.5)) / 0.5)
        if u <= 0:
            return
        off = int(30 * (1 - u))
        tag_lines = wrap(sc["tag"], F(30, "bold"), RW - 16)
        d.rectangle([x, y + 6, x + 4, y + 6 + int((38 * len(tag_lines) - 6) * u)], fill=AMBER)
        for line in tag_lines:
            d.text((x + 16 + off, y), line, font=F(30, "bold"), fill=fade(WHITE, u))
            y += 38
        if sc.get("sub"):
            y += 8
            for line in wrap(sc["sub"], F(20), RW - 16):
                d.text((x + 16 + off, y), line, font=F(20), fill=fade(MUTED, u))
                y += 27

    # --- cards ---
    def hook(self, sc, lt):
        img = self.bg.copy()
        d = ImageDraw.Draw(img)
        # reveal each on-screen line when its sentence is spoken (character share inside each voice line)
        starts = []
        for line in sc["timings"]:
            sentences = [s for s in re.split(r"(?<=[.!?,])\s+", line["text"]) if s]
            total, acc = sum(len(s) for s in sentences), 0
            for s in sentences:
                starts.append(LEAD + line["start"] + (line["end"] - line["start"]) * acc / total)
                acc += len(s)
        y = 190
        for i, line in enumerate(sc["lines"]):
            u = ease_out((lt - starts[min(i, len(starts) - 1)]) / 0.35)
            if u > 0:
                fnt = F(60, "bold") if i < 3 else F(40, "semibold")
                centered(d, y + 18 * (1 - u), line, fnt, fade(AMBER if i == 3 else WHITE, u))
            y += 86 if i < 2 else 104
        return img

    def question(self, sc, lt):
        img = self.bg.copy()
        d = ImageDraw.Draw(img)
        text, fnt = sc["text"], F(60, "bold")
        n = int(clamp((lt - 0.2) * 22, 0, len(text)))
        x = (W - fnt.getlength(text)) / 2
        d.text((x, 300), text[:n], font=fnt, fill=WHITE)
        if n < len(text) or int(lt * 3) % 2 == 0:
            cx = x + fnt.getlength(text[:n]) + 6
            d.rectangle([cx, 314, cx + 5, 382], fill=AMBER)
        return img

    def title(self, sc, lt):
        img = self.bg.copy()
        d = ImageDraw.Draw(img)
        u = ease_out(lt / 0.7)
        s = int(96 * (0.8 + 0.2 * u))
        logo(d, W / 2 - s / 2, 170 - 10 * (1 - u), s)
        centered(d, 290, "QualityTrace", F(76, "bold"), fade(WHITE, u))
        v = ease_out((lt - 0.8) / 0.6)
        centered(d, 400 + 12 * (1 - v), "8D investigations & recurrence detection", F(34), fade(MUTED, v))
        centered(d, 444 + 12 * (1 - v), "for Jira, Confluence and Rovo", F(34), fade(MUTED, v))
        w2 = ease_out((lt - 1.6) / 0.5)
        if w2 > 0:
            badge = "Built on Atlassian Forge \u00b7 Rovo agent inside"
            bw = F(18, "semibold").getlength(badge) + 36
            d.rounded_rectangle([(W - bw) / 2, 528, (W + bw) / 2, 564], 18, outline=fade(AMBER, w2), width=2)
            centered(d, 535, badge, F(18, "semibold"), fade(AMBER, w2))
        # the cast
        c2 = ease_out((lt - 2.2) / 0.5)
        if c2 > 0:
            cast = [("Maya", "quality lead", SPEAKERS["M"][1]), ("Sam", "quality engineer", SPEAKERS["S"][1])]
            parts = [(f"{n} ", F(18, "semibold"), col) for n, _, col in cast[:1]] + [(f"· {cast[0][1]}      ", F(18), MUTED)] + \
                    [(f"{cast[1][0]} ", F(18, "semibold"), cast[1][2]), (f"· {cast[1][1]}", F(18), MUTED)]
            x = (W - sum(f.getlength(s) for s, f, _ in parts)) / 2
            for s, f, col in parts:
                d.text((x, 590), s, font=f, fill=fade(col, c2))
                x += f.getlength(s)
        self.captions(d, sc, sc["start"] + lt)
        return img

    def chapter(self, sc, lt):
        img = self.bg.copy()
        d = ImageDraw.Draw(img)
        u = ease_out(lt / 0.5)
        d.text((160 - 40 * (1 - u), 200), f"0{sc['n']}", font=F(140, "bold"), fill=fade(AMBER, u))
        v = ease_out((lt - 0.2) / 0.5)
        d.text((400 + 30 * (1 - v), 222), sc["name"], font=F(96, "bold"), fill=fade(WHITE, v))
        w2 = ease_out((lt - 0.45) / 0.5)
        d.text((404, 356), sc["line"], font=F(34), fill=fade(MUTED, w2))
        d.rectangle([404, 418, 404 + int(420 * w2), 422], fill=AMBER)
        for k in range(4):
            cx = W / 2 - 60 + k * 40
            fill = AMBER if k + 1 == sc["n"] else ((90, 110, 140) if k + 1 < sc["n"] else (40, 60, 86))
            d.ellipse([cx - 6, 560, cx + 6, 572], fill=fill)
        return img

    def stats(self, sc, lt):
        img = self.bg.copy()
        d = ImageDraw.Draw(img)
        items, colw = sc["items"], 360
        x0 = (W - colw * len(items)) / 2
        for k, (num, a, b) in enumerate(items):
            u = ease_out((lt - 0.3 - 0.45 * k) / 0.5)
            if u <= 0:
                continue
            cx = x0 + colw * k + colw / 2
            for text, fnt, y, col in ((num, F(140, "bold"), 140 + 30 * (1 - u), AMBER), (a, F(34), 350, WHITE),
                                      (b, F(22), 398, MUTED)):
                d.text((cx - fnt.getlength(text) / 2, y), text, font=fnt, fill=fade(col, u))
        self.captions(d, sc, sc["start"] + lt)
        return img

    def end(self, sc, lt):
        img = self.bg.copy()
        d = ImageDraw.Draw(img)
        logo(d, W / 2 - 40, 120, 80)
        centered(d, 216, "QualityTrace", F(60, "bold"), WHITE)
        u = ease_out((lt - 0.4) / 0.6)
        centered(d, 312 + 10 * (1 - u), "Find recurring defects before your customer does.", F(34), fade(AMBER, u))
        v = ease_out((lt - 1.4) / 0.6)
        pills = ["Runs on Atlassian Forge", "Acts as the signed-in user", "No data leaves Atlassian"]
        widths = [F(18, "semibold").getlength(p) + 36 for p in pills]
        x = (W - sum(widths) - 16 * (len(pills) - 1)) / 2
        for p, pw in zip(pills, widths):
            d.rounded_rectangle([x, 400, x + pw, 436], 18, outline=fade(GREEN, v), width=2)
            d.text((x + 18, 407), p, font=F(18, "semibold"), fill=fade(WHITE, v))
            x += pw + 16
        w2 = ease_out((lt - 2.4) / 0.6)
        centered(d, 480, "github.com/moelsaka01/qualitytrace", F(22), fade(MUTED, w2))
        self.captions(d, sc, sc["start"] + lt)
        return img


# ---------- audio ----------

def music_bed(n):
    """An original, quiet ambient pad with a soft arpeggio (C - G - Am - F, 4 s per chord)."""
    t = np.arange(n) / SR
    chords = [[261.63, 329.63, 392.00, 493.88], [196.00, 293.66, 392.00, 493.88],
              [220.00, 261.63, 329.63, 440.00], [174.61, 261.63, 349.23, 440.00]]
    bar = 4.0
    left, right = np.zeros(n, np.float32), np.zeros(n, np.float32)
    for b in range(int(math.ceil(n / SR / bar)) + 1):
        ch = chords[b % 4]
        a, z = max(0, int((b * bar - 0.8) * SR)), min(n, int(((b + 1) * bar + 0.8) * SR))
        if a >= z:
            continue
        tt = t[a:z] - b * bar
        env = (np.clip((tt + 0.8) / 1.2, 0, 1) * np.clip((bar + 0.8 - tt) / 1.2, 0, 1)).astype(np.float32)
        for f in ch:
            for det, out in ((0.997, left), (1.003, right)):
                ph = 2 * np.pi * f * det * t[a:z]
                out[a:z] += (np.sin(ph) + 0.2 * np.sin(2 * ph)).astype(np.float32) * env * 0.045
        bass = (np.sin(2 * np.pi * ch[0] / 2 * t[a:z]) * 0.06).astype(np.float32) * env
        left[a:z] += bass
        right[a:z] += bass
        for k in range(8):
            ns = int((b * bar + k * bar / 8) * SR)
            if ns >= n:
                break
            f = ch[[0, 1, 2, 3, 2, 1, 2, 3][k]] * 2
            ln = min(int(0.9 * SR), n - ns)
            tn = np.arange(ln) / SR
            note = (np.sin(2 * np.pi * f * tn) * np.exp(-tn * 5.5) * np.clip(tn / 0.01, 0, 1) * 0.03).astype(np.float32)
            pan = 0.35 + 0.3 * (k % 2)
            left[ns:ns + ln] += note * (1 - pan)
            right[ns:ns + ln] += note * pan
    return np.stack([left, right], 1)


def build_audio(scenes, total, music=True):
    n = int(math.ceil(total * SR))
    voice = np.zeros(n, np.float32)
    for sc in scenes:
        if sc["speech"] is not None:
            s = int((sc["start"] + LEAD) * SR)
            seg = sc["speech"][: n - s]
            voice[s:s + len(seg)] += seg
    speaking = np.abs(voice) > 0.01
    if speaking.any():
        voice *= VOICE_RMS / np.sqrt(np.mean(voice[speaking] ** 2))
    mix = np.stack([voice, voice], 1)
    if music:
        bed = music_bed(n)
        talking = (np.abs(voice) > 0.01).astype(np.float32)
        k = int(0.4 * SR)
        env = np.clip(np.convolve(talking, np.ones(k, np.float32) / k, mode="same") * 4, 0, 1)
        gain = 0.6 - 0.38 * env
        idx = np.arange(n)
        ramp = np.clip(idx / (1.5 * SR), 0, 1) * np.clip((n - idx) / (3 * SR), 0, 1)
        mix += bed * (gain * ramp)[:, None]
    mix = np.tanh(mix * 1.1) / 1.1 * 0.97     # soft-clip the rare peaks instead of hard clipping
    out = BUILD / "mix.wav"
    with wave.open(str(out), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((mix * 32767).astype(np.int16).tobytes())
    return out


def main():
    args = sys.argv[1:]
    segments = json.loads((HERE / "script.json").read_text(encoding="utf-8"))
    scenes, total = build_timeline(segments)
    print(f"{len(scenes)} scenes, {total:.1f}s")
    r = Renderer(scenes, total)
    if "--preview" in args:
        for ts in args[args.index("--preview") + 1].split(","):
            r.frame(float(ts)).save(BUILD / f"preview_{float(ts):06.1f}.png")
        print("previews saved")
        return
    audio = build_audio(scenes, total, music="--no-music" not in args)
    out = HERE / "QualityTrace-demo.mp4"
    ff = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                           "-r", str(FPS), "-i", "-", "-i", str(audio), "-c:v", "libx264", "-preset", "medium",
                           "-crf", "18", "-pix_fmt", "yuv420p",
                           "-af", "volume=3.5dB,alimiter=limit=0.85:level=false", "-c:a", "aac", "-b:a", "192k", "-shortest",
                           "-movflags", "+faststart", str(out)], stdin=subprocess.PIPE)
    frames = int(total * FPS)
    for f in range(frames):
        ff.stdin.write(r.frame(f / FPS).tobytes())
        if f % (FPS * 30) == 0:
            print(f"  {f / FPS:5.0f}s / {total:.0f}s", flush=True)
    ff.stdin.close()
    ff.wait()
    print(f"done -> {out}")


if __name__ == "__main__":
    main()
