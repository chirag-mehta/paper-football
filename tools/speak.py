"""Records the commentator. Needs chatterbox-tts (https://github.com/resemble-ai/chatterbox).

python tools/speak.py <folder for the takes> [takes per line] [only this moment]
"""
import json, sys, time
from pathlib import Path

import torch
import torchaudio
from chatterbox.tts import ChatterboxTTS

# How each mood is spoken. exaggeration: how much feeling. cfg_weight: lower is looser and slower.
MOODS = {
    "warm": dict(exaggeration=0.65, cfg_weight=0.45, temperature=0.8),
    "tense": dict(exaggeration=0.8, cfg_weight=0.4, temperature=0.8),
    "excited": dict(exaggeration=1.1, cfg_weight=0.35, temperature=0.85),
    "wild": dict(exaggeration=1.5, cfg_weight=0.3, temperature=0.9),
}

out = Path(sys.argv[1])
takes = int(sys.argv[2]) if len(sys.argv) > 2 else 3
only = sys.argv[3].split(",") if len(sys.argv) > 3 else None
out.mkdir(parents=True, exist_ok=True)
script = json.loads((Path(__file__).parent / "commentary.json").read_text())
model = ChatterboxTTS.from_pretrained("mps" if torch.backends.mps.is_available() else "cpu")

for moment, group in script.items():
    if only and moment not in only:
        continue
    for i, line in enumerate(group["lines"]):
        for take in range(takes):
            path = out / f"{moment}-{i}-{take}.wav"
            if path.exists():
                continue
            began = time.time()
            torch.manual_seed(take * 101 + i)
            wav = model.generate(line, **MOODS[group["mood"]])
            torchaudio.save(str(path), wav.cpu(), model.sr)
            print(f"{path.name} {wav.shape[1] / model.sr:.1f}s, took {time.time() - began:.0f}s", flush=True)
