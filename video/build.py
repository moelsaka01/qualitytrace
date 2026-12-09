"""Build the QualityTrace demo video from screenshots + TTS narration.

Usage: python build.py <screenshot_dir>
Needs ffmpeg/ffprobe on PATH and build/NN.wav from tts.ps1.
"""
import json
import re
import shutil
import subprocess
import sys
import textwrap
from pathlib import Path

HERE = Path(__file__).resolve().parent
BUILD = HERE / "build"
W, H = 1280, 720
SHOT_H = 596           # screenshot area height; captions sit below it
BG = "0x0f2742"         # dark navy
FONT = "C\\:/Windows/Fonts/segoeui.ttf"
FONT_BOLD = "C\\:/Windows/Fonts/segoeuib.ttf"
PAD = 0.7               # silence after each narration line (seconds)
FPS = 30

CAPTION_FIXES = [
    ("Quality Trace", "QualityTrace"), ("eight D", "8D"), ("Eight D", "8D"), ("F M E A", "FMEA"),
    ("P N 4471 B", "PN-4471-B"), ("five why", "5-Why"), ("poka yoke", "poka-yoke"),
    ("over torque", "over-torque"), ("signed in", "signed-in"),
    ("Risk priority number two hundred and forty", "Risk priority number (RPN) 240"),
    ("Severity eight, occurrence six, detection five", "Severity 8, occurrence 6, detection 5"),
    ("five of eight", "5 of 8"), ("station four", "station 4"), ("Nine cracked", "9 cracked"),
    ("four similar", "4 similar"), ("twelve months", "12 months"),
]


def run(args, **kw):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, **kw)


def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         check=True, capture_output=True, text=True).stdout
    return float(out.strip())


def caption(text):
    for a, b in CAPTION_FIXES:
        text = text.replace(a, b)
    return text


def esc(text):
    # drawtext escaping for text passed inside single quotes
    return text.replace("\\", "\\\\").replace("'", "’").replace(":", "\\:").replace("%", "\\%")


def caption_chunks(text, limit=110):
    """Split into sentences, then merge neighbours while they fit on about two lines."""
    sentences = [s for s in re.split(r"(?<=[.!?:])\s+", text) if s]
    chunks = []
    for s in sentences:
        if chunks and len(chunks[-1]) + 1 + len(s) <= limit:
            chunks[-1] += " " + s
        else:
            chunks.append(s)
    return chunks


def srt_time(t):
    ms = int(round(t * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


def card_filter(lines):
    """Title card: first line large and bold, the rest smaller."""
    parts = [f"color=c={BG}:s={W}x{H}:r={FPS}"]
    total = len(lines)
    y0 = H / 2 - (70 + 50 * (total - 1)) / 2
    for i, line in enumerate(lines):
        if i == 0:
            parts.append(f"drawtext=fontfile='{FONT_BOLD}':text='{esc(line)}':fontsize=64:fontcolor=white:x=(w-text_w)/2:y={y0:.0f}")
        else:
            y = y0 + 90 + 50 * (i - 1)
            parts.append(f"drawtext=fontfile='{FONT}':text='{esc(line)}':fontsize=34:fontcolor=0xc9d6e3:x=(w-text_w)/2:y={y:.0f}")
    return ",".join(parts)


def main():
    shots = Path(sys.argv[1])
    segments = json.loads((HERE / "script.json").read_text(encoding="utf-8"))
    clips, subs, t = [], [], 0.0
    for i, seg in enumerate(segments):
        wav = BUILD / f"{i:02}.wav"
        dur = duration(wav) + PAD
        clip = BUILD / f"seg{i:02}.mp4"
        fade = f"fade=t=in:st=0:d=0.25,fade=t=out:st={dur - 0.25:.2f}:d=0.25"
        if "card" in seg:
            vf = card_filter(seg["card"].split("|")) + f",{fade}"
            run(["ffmpeg", "-y", "-f", "lavfi", "-i", vf, "-i", str(wav), "-af", f"apad=pad_dur={PAD}",
                 "-t", f"{dur:.2f}", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", str(FPS),
                 "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2", str(clip)])
        else:
            src = next(shots.glob(f"*{seg['img']}.jpg"))
            frame = BUILD / f"shot{i:02}.jpg"
            shutil.copyfile(src, frame)
            vf = (f"scale=-2:{SHOT_H}:flags=lanczos,pad={W}:{H}:(ow-iw)/2:8:color={BG},"
                  f"setsar=1,format=yuv420p,{fade}")
            run(["ffmpeg", "-y", "-loop", "1", "-framerate", str(FPS), "-i", str(frame), "-i", str(wav),
                 "-af", f"apad=pad_dur={PAD}", "-t", f"{dur:.2f}", "-vf", vf,
                 "-c:v", "libx264", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-r", str(FPS),
                 "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2", str(clip)])
            # One caption per sentence group, timed by its share of the characters.
            chunks = caption_chunks(caption(seg["say"]))
            speak = dur - PAD
            total_chars = sum(len(c) for c in chunks)
            start = t + 0.1
            for c in chunks:
                end = start + speak * len(c) / total_chars
                subs.append((start, end, c))
                start = end
        clips.append(clip)
        t += dur
        print(f"segment {i:02}: {dur:5.1f}s")

    (BUILD / "list.txt").write_text("".join(f"file '{c.name}'\n" for c in clips), encoding="utf-8")
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "joined.mp4"], cwd=BUILD)

    with open(BUILD / "subs.srt", "w", encoding="utf-8") as f:
        for n, (a, b, text) in enumerate(subs, 1):
            wrapped = "\n".join(textwrap.wrap(text, 72))
            f.write(f"{n}\n{srt_time(a)} --> {srt_time(b)}\n{wrapped}\n\n")
    # libass scales FontSize from a 288-line canvas: 10.5 is about 26 px at 720p.
    style = "FontName=Segoe UI,FontSize=10.5,PrimaryColour=&H00FFFFFF,BorderStyle=1,Outline=0,Shadow=0,MarginV=6,Alignment=2,WrapStyle=2"
    out = HERE / "QualityTrace-demo.mp4"
    run(["ffmpeg", "-y", "-i", "joined.mp4", "-vf", f"subtitles=subs.srt:force_style='{style}'",
         "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy",
         "-movflags", "+faststart", str(out)], cwd=BUILD)
    print(f"total {t:.1f}s -> {out}")


if __name__ == "__main__":
    main()
