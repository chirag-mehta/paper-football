import type lines from "../tools/commentary.json"; // only the names of the moments, not the words
import type { Team } from "./rules";
import { BIG, type Cue, NEWS, SMALL_TALK, type Weight } from "./story";

export type Moment = keyof typeof lines;

// When does the commentator speak, wait, interrupt or keep quiet? He has one voice, and says one
// thing at a time. The voice itself is in voice.ts.

export type Take = { line: number; seconds: number }; // one way to say something, and how long it takes
export interface Voice {
  now(): number;
  takes(moment: Moment, us: Team): Take[];
  speak(moment: Moment, line: number, us: Team): void;
  hush(): void; // stop in the middle of a word
}

const PATIENCE: Record<Weight, number> = { 0: 0.7, 1: 1.5, 2: 2.2, 3: 3 }; // seconds before it is too late to say
export const LOOKING = 3.5; // between two kicks there is more time
const BREATH: Record<Weight, number> = { 0: 0.45, 1: 0.12, 2: 0.05, 3: 0 }; // silence between two lines
const OFTEN: Partial<Record<Moment, number>> = { throwReady: 0.6, keeperHasIt: 0.3, longOne: 0.35 }; // the rest, always

type Line = { weight: Weight; ends: number; passing: boolean };

export class Commentator {
  private unsaid = new Map<Moment, number[]>(); // never the same line again until all the others have had a turn
  private last = new Map<Moment, number>();
  private next: { cues: Cue[]; until: number; passing: boolean; room: number } | null = null;
  private line: Line | null = null;
  private quietFrom = -Infinity;

  constructor(private voice: Voice, private said: (cue: Cue) => void) {}

  get talking() {
    return this.line !== null;
  }

  // The first cue matters most, and the others follow it.
  // room: how many seconds he has, when something is about to happen. Those lines may be cut short.
  // patience: how long the first one may wait for its turn.
  say(cues: Cue[], { room = Infinity, patience = 0 } = {}) {
    if (room < Infinity) this.next = null; // the time for looking around is over
    if (!cues.length || Math.random() > (OFTEN[cues[0].moment] ?? 1)) return;
    const now = this.voice.now();
    const { weight } = cues[0];
    const passing = room < Infinity;
    this.finish(now);
    // Something is about to happen, or a kick is over: whatever he was saying is old news.
    if (this.line) {
      const cutsIn = this.line.passing ? !passing : !patience && weight > this.line.weight && weight >= (passing ? NEWS : BIG);
      if (cutsIn) {
        this.voice.hush();
        this.line = null;
        this.quietFrom = now - 1;
      } else if (passing) return; // too late to shout about it afterwards
    }
    if (this.next && this.next.cues[0].weight > weight) return;
    this.next = { cues, until: now + (patience || PATIENCE[weight]), passing, room: now + room };
    this.update();
  }

  // Every frame.
  update() {
    const now = this.voice.now();
    this.finish(now);
    const { next } = this;
    if (this.line || !next) return;
    if (now > next.until) return void (this.next = null);
    if (now - this.quietFrom < BREATH[next.cues[0].weight]) return;
    const cue = next.cues.shift()!;
    const seconds = this.speak(cue, next.room - now);
    if (!seconds) return void (this.next = null);
    this.line = { weight: cue.weight, ends: now + seconds, passing: next.passing };
    this.said(cue);
    if (next.cues.length) next.until = this.line.ends + PATIENCE[NEWS]; // the rest of it follows on
    else this.next = null;
  }

  private finish(now: number) {
    if (!this.line || now < this.line.ends) return;
    this.line = null;
    this.quietFrom = now;
  }

  // Says it in words he hasn't used for the longest time, if they fit.
  private speak({ moment, us }: Cue, room: number) {
    const takes = this.voice.takes(moment, us);
    if (!takes.length) return 0;
    let left = (this.unsaid.get(moment) ?? []).filter((line) => takes.some((take) => take.line === line));
    if (!left.length) {
      left = takes.map((take) => take.line);
      if (left.length > 1) left = left.filter((line) => line !== this.last.get(moment));
    }
    const seconds = (line: number) => takes.find((take) => take.line === line)!.seconds;
    const fitting = left.filter((line) => seconds(line) <= room);
    // Nothing fits? The shortest one will have to do, even if it is cut off.
    const line = fitting.length
      ? fitting[Math.floor(Math.random() * fitting.length)]
      : left.reduce((a, b) => (seconds(b) < seconds(a) ? b : a));
    this.unsaid.set(moment, left.filter((other) => other !== line));
    this.last.set(moment, line);
    this.voice.speak(moment, line, us);
    return seconds(line);
  }
}
