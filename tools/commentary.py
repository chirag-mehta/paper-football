"""Picks the best take of every line and packs them into one file for the game.

python tools/commentary.py <folder with the takes> <heard.tsv>

Takes are called <moment>-<line>-<who>-<take>.wav, where who is blue, red or both.
heard.tsv is what a computer heard in every take: swiftc -parse-as-library -O tools/hear.swift -o hear, then
./hear takes/*.wav > heard.tsv (needs macOS 26). A take only counts if it says the right words.
Needs ffmpeg, librosa and soundfile.
"""
import json, re, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import librosa
import numpy as np
import soundfile

RATE = 44100
TEAMS = {"blue": ("Blue", "Red"), "red": ("Red", "Blue")}
KEEN = {"drama", "excited", "wild", "gutted", "stunned", "tense"}  # moods where the liveliest take is the best one
WHISPER = 0.4  # a commentator never whispers: at least this much of a take must be voice, not breath
# How loud each mood is. Louder than life for the quiet ones, or the crowd would drown them.
LOUDNESS = {"drama": 0.12, "warm": 0.1, "bright": 0.11, "amused": 0.11, "tense": 0.115, "gutted": 0.125, "stunned": 0.125, "excited": 0.135, "wild": 0.15}
here = Path(__file__).parent


# Things that sound the same, or close enough for a computer that is only listening.
SOUNDS_LIKE = [
    (r"goo+al|\bgold\b|\bgo\b", "goal"), (r"\b(o+h+|a+h+)\b", "oh"), (r"10", "ten"), (r"1st", "first"), (r"4|\bfour\b", "for"),
    (r"5", "five"), (r"3", "three"), (r"center", "centre"), (r"favorite", "favourite"), (r"anytime", "any time"), (r"\bokay\b", "ok"),
    (r"\b(they're|there)\b", "their"), (r"keep her", "keeper"), (r"\b(red|blue) habit", r"\1 have it"), (r"\bblew a\b", "blue are"),
    (r"\b(red|blue) (or|her)\b", r"\1 are"), (r"\bredder\b", "red are"), (r"red knee", "red need"), (r"they've", "they"),
    (r"red,? red,? that", "red read that"), (r"^and it comes", "in it comes"), (r"giving", "given"), (r"\bhe's stopped", "he stopped"), (r"a pastor", "a pass to"),
]


def words(text):
    text = text.lower().replace("\u2019", "'")
    for heard, meant in SOUNDS_LIKE:
        text = re.sub(heard, meant, text)
    found = re.sub(r"[^a-z ]", "", re.sub(r"[-.,!?]", " ", text.replace("'", ""))).split()
    while len(found) > 1 and found[0] == "oh":  # a gasp before the line is always welcome
        found = found[1:]
    return found


def trim(sound):
    """Cut the silence and breath before and after."""
    parts = librosa.effects.split(sound, top_db=36, frame_length=2048, hop_length=256)
    start, end = max(parts[0][0] - int(0.015 * RATE), 0), min(parts[-1][1] + int(0.1 * RATE), len(sound))
    sound = sound[start:end].copy()
    fade = int(0.05 * RATE)
    sound[-fade:] *= np.linspace(1, 0, fade)
    return sound


def voice(sound):
    """How high the voice is, how much it moves, and how much of it is voice instead of breath."""
    slow = librosa.resample(sound, orig_sr=RATE, target_sr=16000)
    pitch, voiced, _ = librosa.pyin(slow, fmin=60, fmax=700, sr=16000, frame_length=1024, hop_length=256)
    level = librosa.feature.rms(y=slow, frame_length=1024, hop_length=256)[0]
    speaking = level > level.max() * 0.08
    pitch = pitch[voiced]
    if len(pitch) < 4:
        return 0.0, 0.0, 0.0
    full = float(np.sum(voiced & speaking) / np.sum(speaking))
    return float(np.median(pitch)), float(np.std(12 * np.log2(pitch / np.median(pitch)))), full


def said(line, who):
    return line if who == "both" else line.replace("{us}", TEAMS[who][0]).replace("{them}", TEAMS[who][1])


def best(job):
    """The best take of a line, as an MP3 and its length."""
    moment, mood, i, line, who, takes, heard = job
    text = said(line, who)
    choices = []
    for path in sorted(takes.glob(f"{moment}-{i}-{who}-*.wav")):
        if words(heard.get(path.name, "")) != words(text):
            continue
        sound = trim(librosa.load(path, sr=RATE)[0])
        seconds = len(sound) / RATE
        if not 0.03 * len(text) < seconds < 0.13 * len(text) + 2.6:
            continue  # rushed, or stuck on a word
        high, lively, full = voice(sound)
        if full < WHISPER:
            continue
        clipped = float(np.mean(np.abs(sound) > 0.985))
        if clipped > 0.002:
            continue
        choices.append((high / 50 + lively if mood in KEEN else lively, path.name, sound))
    if not choices:
        return None
    _, _, sound = max(choices, key=lambda choice: choice[0])
    return mp3(sound, mood), len(sound) / RATE


def mp3(sound, mood):
    loud = np.sqrt(np.mean(sound[np.abs(sound) > 0.01] ** 2))
    sound = np.tanh(sound * LOUDNESS[mood] / loud * 1.1) / 1.1  # shouts are rounded off, never cut off
    made = subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-ar", "32000", "-b:a", "48k", "-f", "mp3", "-"],
        input=sound.astype("<f4").tobytes(), capture_output=True, check=True,
    )
    return made.stdout


def main():
    takes = Path(sys.argv[1])
    heard = dict(line.rstrip("\n").split("\t") for line in open(sys.argv[2]) if ".wav\t" in line)
    script = json.loads((here / "commentary.json").read_text())
    jobs = [
        (moment, group["mood"], i, line, who, takes, heard)
        for moment, group in script.items()
        for i, line in enumerate(group["lines"])
        for who in (["blue", "red"] if "{" in line else ["both"])
    ]
    with ProcessPoolExecutor(6) as pool:
        made = list(pool.map(best, jobs, chunksize=8))
    places = {moment: [[] for _ in group["lines"]] for moment, group in script.items()}
    packed, seconds, missing = bytearray(), 0, []
    # The first lines of every moment come first in the file, so he soon has something to say about everything.
    for (moment, _, i, _, who, *_), take in sorted(zip(jobs, made), key=lambda pair: pair[0][2]):
        if not take:
            missing.append(f"{moment}-{i}-{who}")
            places[moment][i].append(None)
            continue
        sound, length = take
        places[moment][i].append([len(packed), len(sound), round(length, 2)])
        packed += sound
        seconds += length
    (here.parent / "src/commentary-takes.json").write_text(json.dumps(places, separators=(",", ":")) + "\n")
    (here.parent / "public/sounds/commentary.bin").write_bytes(packed)
    print(f"{len(jobs) - len(missing)} of {len(jobs)} recordings, {seconds / 60:.1f} minutes, {len(packed) / 1e6:.1f} MB")
    print("No good take yet:", ",".join(missing) or "none")
    for moment, places_of in places.items():
        if not any(place for versions in places_of for place in versions):
            print("NOTHING AT ALL FOR", moment)


if __name__ == "__main__":
    main()
