import times from "./commentary-times.json"; // made by tools/commentary.py: where each line is in the recording

export type Moment = keyof typeof times;

// Small talk fills a silence. News may wait a moment for its turn. Something big cuts in.
const SMALL_TALK = 0;
const NEWS = 1;
const BIG = 2;
const IMPORTANCE: Partial<Record<Moment, number>> = {
  pass: SMALL_TALK, throwIn: SMALL_TALK, restart: SMALL_TALK, waiting: SMALL_TALK, placing: SMALL_TALK,
  goal: BIG, ownGoal: BIG, save: BIG, miss: BIG, block: BIG, bluesWin: BIG, redsWin: BIG,
}; // everything else is news
const OFTEN: Partial<Record<Moment, number>> = { pass: 0.65, throwIn: 0.5, restart: 0.6 }; // the rest, always
const BREATH = 2.5; // seconds of silence before any small talk
const PATIENCE = 1.6; // seconds before news is old
const GAP = 0.12; // between two lines in a row

type Line = { source: AudioBufferSourceNode; volume: GainNode; ends: number; importance: number };

// One voice, one line at a time, and never the same line again until all the others have had a turn.
export class Commentator {
  private unsaid: Partial<Record<Moment, number[]>> = {};
  private next: Moment[] = [];
  private stale = 0;
  private line: Line | null = null;
  private quietSince = -Infinity;

  constructor(private ctx: AudioContext, private recording: AudioBuffer, private to: AudioNode) {}

  get talking() {
    return this.line !== null;
  }

  // Several moments are said one after the other.
  say(...moments: Moment[]) {
    const now = this.ctx.currentTime;
    const importance = IMPORTANCE[moments[0]] ?? NEWS;
    if (Math.random() > (OFTEN[moments[0]] ?? 1)) return;
    if (importance === SMALL_TALK && (this.line || this.next.length || now - this.quietSince < BREATH)) return;
    this.next = moments;
    this.stale = now + PATIENCE;
    if (this.line && importance === BIG && this.line.importance < BIG) {
      this.line.volume.gain.setTargetAtTime(0, now, 0.03);
      this.line.source.stop(now + 0.15);
      this.line = null;
    }
    this.update();
  }

  update() {
    const now = this.ctx.currentTime;
    if (this.line && now >= this.line.ends) {
      this.line = null;
      this.quietSince = now;
    }
    if (this.line) return;
    if (now > this.stale) this.next = [];
    const moment = this.next.shift();
    if (!moment) return;
    this.speak(moment, now + 0.02);
    if (this.next.length) this.stale = this.line!.ends + PATIENCE; // the rest of it follows on
  }

  private speak(moment: Moment, at: number) {
    const [start, length] = times[moment][this.pick(moment)];
    const source = this.ctx.createBufferSource();
    source.buffer = this.recording;
    const volume = this.ctx.createGain();
    source.connect(volume).connect(this.to);
    source.start(at, start, length);
    this.line = { source, volume, ends: at + length + GAP, importance: IMPORTANCE[moment] ?? NEWS };
  }

  private pick(moment: Moment) {
    let left = this.unsaid[moment];
    if (!left?.length) left = this.unsaid[moment] = times[moment].map((_, i) => i);
    return left.splice(Math.floor(Math.random() * left.length), 1)[0];
  }
}
