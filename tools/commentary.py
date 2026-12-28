"""Picks the best take of every line and joins them into one recording for the game.

python tools/commentary.py <folder with the takes> <heard.tsv>

heard.tsv is what a computer heard in every take: swiftc -parse-as-library -O tools/hear.swift -o hear, then
./hear takes/*.wav > heard.tsv (needs macOS 26). A take only counts if it says exactly the right words.
"""
import json, re, subprocess, sys
from pathlib import Path

import librosa
import numpy as np
import soundfile

RATE = 24000
PAUSE = 0.25  # seconds of silence between lines
here = Path(__file__).parent
takes = Path(sys.argv[1])
heard = dict(line.rstrip("\n").split("\t") for line in open(sys.argv[2]) if ".wav\t" in line)
script = json.loads((here / "commentary.json").read_text())


def words(text):
    text = text.lower().replace("center", "centre").replace("underway", "under way").replace("5", "five").replace("1st", "first")
    return re.sub(r"[^a-z ]", "", text.replace("-", " ")).split()


def trim(sound):
    """Cut the silence and breath before and after."""
    parts = librosa.effects.split(sound, top_db=34, frame_length=1024, hop_length=256)
    start, end = max(parts[0][0] - int(0.02 * RATE), 0), min(parts[-1][1] + int(0.08 * RATE), len(sound))
    sound = sound[start:end].copy()
    fade = int(0.03 * RATE)
    sound[-fade:] *= np.linspace(1, 0, fade)
    return sound


def feeling(sound):
    """How high and how lively the voice is."""
    pitch, voiced, _ = librosa.pyin(sound, fmin=70, fmax=600, sr=RATE, frame_length=2048)
    pitch = pitch[voiced]
    if len(pitch) < 5:
        return 0, 0
    return float(np.median(pitch)), float(np.std(12 * np.log2(pitch / np.median(pitch))))


joined, times, missing = [], {}, []
at = 0.0
for moment, group in script.items():
    times[moment] = []
    for i, line in enumerate(group["lines"]):
        choices = []
        for path in sorted(takes.glob(f"{moment}-{i}-*.wav")):
            if words(heard.get(path.name, "")) != words(line):
                continue
            sound = trim(librosa.load(path, sr=RATE)[0])
            seconds = len(sound) / RATE
            if not 0.035 * len(line) - 0.2 < seconds < 0.13 * len(line) + 0.7:
                continue  # rushed, or stuck on a word
            high, lively = feeling(sound)
            if high > 400:
                continue  # a screech
            keen = group["mood"] in ("excited", "wild")
            choices.append((high / 40 + lively if keen else lively, path.name, sound, high))
        if not choices:
            missing.append((f"{moment}-{i}", line, [heard.get(p.name) for p in sorted(takes.glob(f"{moment}-{i}-*.wav"))]))
            continue
        score, name, sound, high = max(choices, key=lambda choice: choice[0])
        print(f"{name:18} of {len(choices)}  {len(sound) / RATE:.1f}s  {high:.0f}Hz  {line}")
        loud = np.sqrt(np.mean(sound**2))
        sound = np.clip(sound * 0.13 / loud, -0.95, 0.95)
        times[moment].append([round(at, 3), round(len(sound) / RATE, 3)])
        joined += [sound, np.zeros(int(PAUSE * RATE))]
        at += len(sound) / RATE + int(PAUSE * RATE) / RATE

if missing:
    print("\nNo good take yet:")
    for name, line, tries in missing:
        print(" ", name, "|", line, "|", tries)
if any(not lines for lines in times.values()):
    sys.exit("Some moments have no lines at all, so nothing was written.")
wav = takes / "commentary-joined.wav"
soundfile.write(wav, np.concatenate(joined), RATE)
out = here.parent / "public/sounds/commentary.mp3"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-b:a", "64k", out], check=True, stdin=subprocess.DEVNULL)
(here.parent / "src/commentary-times.json").write_text(json.dumps(times, separators=(",", ":")) + "\n")
print(f"{sum(map(len, times.values()))} lines, {at:.0f}s, {out.stat().st_size // 1024}KB")
