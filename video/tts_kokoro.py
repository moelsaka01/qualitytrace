"""Voice the script.json dialogue with Kokoro (local, open-source neural TTS): Maya and Sam.

Usage: python tts_kokoro.py
Each segment's "talk" is a list of [speaker, line]. Writes build/NN.wav (48 kHz mono 16-bit, the
format build.py expects) and build/NN.json with each line's start/end time inside that wav.
Needs: pip install kokoro-onnx soundfile, and models/kokoro-v1.0.onnx + models/voices-v1.0.bin from
https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0).
"""
import json
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

HERE = Path(__file__).resolve().parent
BUILD = HERE / "build"
VOICES = {"M": ("af_heart", 1.0), "S": ("am_michael", 1.0)}   # Maya (female), Sam (male)
GAP_SAME, GAP_SWITCH = 0.22, 0.38                                # pause between lines, in seconds


def trim(samples, sr, keep=0.06, threshold=0.004):
    """Cut leading and trailing silence, keeping a short natural margin."""
    loud = np.flatnonzero(np.abs(samples) > threshold)
    if not len(loud):
        return samples
    return samples[max(0, loud[0] - int(keep * sr)): min(len(samples), loud[-1] + int(keep * sr))]


def main():
    BUILD.mkdir(exist_ok=True)
    for old in list(BUILD.glob("[0-9][0-9].wav")) + list(BUILD.glob("[0-9][0-9].json")):
        old.unlink()
    kokoro = Kokoro(str(HERE / "models" / "kokoro-v1.0.onnx"), str(HERE / "models" / "voices-v1.0.bin"))
    segments = json.loads((HERE / "script.json").read_text(encoding="utf-8"))
    for i, seg in enumerate(segments):
        if not seg.get("talk"):
            continue
        parts, timings, t, sr, prev = [], [], 0.0, 24000, None
        for speaker, text in seg["talk"]:
            voice, speed = VOICES[speaker]
            samples, sr = kokoro.create(text, voice=voice, speed=speed, lang="en-us")
            samples = trim(np.asarray(samples, np.float32), sr)
            if prev is not None:
                gap = np.zeros(int((GAP_SWITCH if speaker != prev else GAP_SAME) * sr), np.float32)
                parts.append(gap)
                t += len(gap) / sr
            parts.append(samples)
            timings.append({"speaker": speaker, "text": text, "start": round(t, 3), "end": round(t + len(samples) / sr, 3)})
            t += len(samples) / sr
            prev = speaker
        raw = BUILD / f"{i:02}_raw.wav"
        sf.write(raw, np.concatenate(parts), sr, subtype="PCM_16")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-ar", "48000", "-ac", "1",
                        "-sample_fmt", "s16", str(BUILD / f"{i:02}.wav")], check=True)
        raw.unlink()
        (BUILD / f"{i:02}.json").write_text(json.dumps(timings, indent=1), encoding="utf-8")
        print(f"{i:02}: {t:5.1f}s  " + " | ".join(f"{s}: {x[:28]}" for s, x in seg["talk"]))


if __name__ == "__main__":
    main()
