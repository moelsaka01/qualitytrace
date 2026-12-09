"""Narrate every script.json segment that has a "say" line with Kokoro (local, open-source neural TTS).

Usage: python tts_kokoro.py [voice] [speed]      e.g. python tts_kokoro.py af_heart 1.0
Writes build/NN.wav as 48 kHz mono 16-bit, the format build.py expects.
Needs: pip install kokoro-onnx soundfile, and models/kokoro-v1.0.onnx + models/voices-v1.0.bin from
https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0).
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = Path(__file__).resolve().parent
BUILD = HERE / "build"


def trim(samples, sr, keep=0.08, threshold=0.004):
    """Cut leading and trailing silence, keeping a short natural margin."""
    loud = np.flatnonzero(np.abs(samples) > threshold)
    if not len(loud):
        return samples
    a = max(0, loud[0] - int(keep * sr))
    b = min(len(samples), loud[-1] + int(keep * sr))
    return samples[a:b]


def main():
    voice = sys.argv[1] if len(sys.argv) > 1 else "af_heart"
    speed = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
    BUILD.mkdir(exist_ok=True)
    for old in BUILD.glob("[0-9][0-9].wav"):
        old.unlink()
    kokoro = Kokoro(str(HERE / "models" / "kokoro-v1.0.onnx"), str(HERE / "models" / "voices-v1.0.bin"))
    segments = json.loads((HERE / "script.json").read_text(encoding="utf-8"))
    for i, seg in enumerate(segments):
        if not seg.get("say"):
            continue
        samples, sr = kokoro.create(seg["say"], voice=voice, speed=speed, lang="en-us")
        samples = trim(np.asarray(samples, np.float32), sr)
        raw = BUILD / f"{i:02}_raw.wav"
        sf.write(raw, samples, sr, subtype="PCM_16")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-ar", "48000", "-ac", "1",
                        "-sample_fmt", "s16", str(BUILD / f"{i:02}.wav")], check=True)
        raw.unlink()
        print(f"{i:02}: {len(samples) / sr:5.1f}s  {seg['say'][:60]}")


if __name__ == "__main__":
    main()
