"""Records the commentator with Fish Audio Drama 3, one file per take.

python tools/speak.py <folder with the model> <folder for the takes> [takes per line] [only these, with commas]

"Only these" are names of moments, or of single recordings such as goal-3-blue.
Needs a Mac with 36 GB of memory, mlx-audio, and the model: huggingface.co/mlx-community/fish-audio-drama-3-4bit
Takes that are already there are kept, so it can be stopped and started again.
"""
import json, sys, time
from pathlib import Path

import mlx.core as mx
import numpy as np
import soundfile
from mlx_audio.tts.utils import load_model

here = Path(__file__).parent
TEAMS = {"blue": ("Blue", "Red"), "red": ("Red", "Blue")}
# The voice. The model made it up itself, saying these words, and it copies it in every line.
VOICE = str(here / "commentator.wav")
VOICE_SAYS = (
    "Oh, he's found him! What a ball that is! Blue are pouring forward now, he shoots, and it's in! "
    "It's in! Goal! Oh, that is absolutely magnificent! Listen to this place!"
)
# How each mood is played.
MOODS = {
    "drama": "live commentator building the drama, loud and clear, voice rising",
    "warm": "warm and welcoming, in full voice",
    "bright": "pleased, bright",
    "amused": "amused, trying not to laugh",
    "tense": "urgent, leaning forward, voice rising",
    "excited": "excited, loud, fast",
    "gutted": "groaning in agony, loud",
    "stunned": "stunned, voice cracking in disbelief",
    "wild": "screaming with joy at the top of his voice",
}


def main():
    model = load_model(sys.argv[1])
    out = Path(sys.argv[2])
    takes = int(sys.argv[3]) if len(sys.argv) > 3 else 2
    only = sys.argv[4].split(",") if len(sys.argv) > 4 else None
    out.mkdir(parents=True, exist_ok=True)
    script = json.loads((here / "commentary.json").read_text())
    jobs = []
    for take in range(takes):
        for moment, group in script.items():
            for i, line in enumerate(group["lines"]):
                for who in ["blue", "red"] if "{" in line else ["both"]:
                    name = f"{moment}-{i}-{who}"
                    path = out / f"{name}-{take}.wav"
                    if path.exists() or (only and moment not in only and name not in only):
                        continue
                    us, them = TEAMS.get(who, ("", ""))
                    text = line.replace("{us}", us).replace("{them}", them)
                    jobs.append((path, f"[{MOODS[group['mood']]}] {text}", take * 1000 + i))
    began = time.time()
    for n, (path, text, seed) in enumerate(jobs, 1):
        mx.random.seed(seed)
        parts = model.generate(text=text, ref_audio=VOICE, ref_text=VOICE_SAYS)
        sound = np.concatenate([np.asarray(part.audio).reshape(-1) for part in parts])
        half = path.with_suffix(".part")
        soundfile.write(half, sound, model.sample_rate, format="WAV")
        half.rename(path)
        if n % 25 == 0:
            print(f"{n} of {len(jobs)}, {time.time() - began:.0f}s", flush=True)


if __name__ == "__main__":
    main()
