import type { Moment, Take, Voice } from "./commentary";
import takes from "./commentary-takes.json"; // made by tools/commentary.py: where each line is in the file
import type { Team } from "./rules";

// The recorded voice of the commentator. Every line is a little MP3 of its own, and they are all in
// one file. Only the line he is saying is unpacked: all of them together would fill the memory.

// For each moment, its lines. A line that names the teams was recorded twice: about Blue, and about Red.
type Place = [start: number, size: number, seconds: number]; // bytes, bytes, seconds
const PLACES = takes as unknown as Partial<Record<Moment, (Place | null)[][]>>;

const FADE = 0.03; // seconds
const file = new Uint8Array(Math.max(0, ...Object.values(PLACES).flat(2).map((place) => (place ? place[0] + place[1] : 0))));
let arrived = 0; // bytes so far. The first lines can be said before the last ones are here

// Fetching starts with the page. The file starts with what he needs first.
async function fetchLines() {
  if (!file.length) return;
  const answer = await fetch(`${import.meta.env.BASE_URL}sounds/commentary.bin`);
  if (!answer.ok || !answer.body) throw new Error("No commentary");
  const reader = answer.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    file.set(value.subarray(0, file.length - arrived), arrived);
    arrived = Math.min(arrived + value.length, file.length);
  }
}
fetchLines().catch((problem) => console.warn(problem)); // then the match goes on without him

export class RecordedVoice implements Voice {
  private speaking = 0; // goes up with every line, so a late one knows it is too late
  private line: { source: AudioBufferSourceNode; volume: GainNode } | null = null;

  constructor(private ctx: AudioContext, private to: AudioNode) {}

  now() {
    return this.ctx.currentTime;
  }

  takes(moment: Moment, us: Team): Take[] {
    return (PLACES[moment] ?? []).flatMap((_, line) => {
      const place = this.place(moment, line, us);
      return place && place[0] + place[1] <= arrived ? [{ line, seconds: place[2] }] : [];
    });
  }

  private place(moment: Moment, line: number, us: Team) {
    const versions = PLACES[moment]![line];
    return versions[us - 1] ?? (versions.length === 1 ? versions[0] : null);
  }

  async speak(moment: Moment, line: number, us: Team) {
    const mine = ++this.speaking;
    const [start, size] = this.place(moment, line, us)!;
    const buffer = await this.ctx.decodeAudioData(file.slice(start, start + size).buffer);
    if (mine !== this.speaking) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const volume = this.ctx.createGain();
    source.connect(volume).connect(this.to);
    source.start();
    this.line = { source, volume };
  }

  hush() {
    this.speaking++;
    if (!this.line) return;
    const { source, volume } = this.line;
    volume.gain.setTargetAtTime(0, this.now(), FADE);
    source.stop(this.now() + FADE * 5);
    this.line = null;
  }
}
