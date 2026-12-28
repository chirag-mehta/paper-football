import { Vector2 } from "three";
import { type Idea, LEVELS, type Level } from "./brain";
import { FLICK } from "./flick";
import { type Ball, type Player, type Point, type Team, mayKick } from "./rules";
import type { Question } from "./thinking";

// The computer's hand. It holds the same pencil as you do, and can only lean it and press.
// While it thinks, it leans a little towards each thing it could do, so you can see what's on its mind.

const ARRIVES = 0.45; // seconds for the hand to come in
const HINT = 8; // degrees it leans while it is only thinking
const LINES_UP = 0.35; // a last moment upright, before it presses
const PRESSES = 0.6; // seconds to go from upright to as far as it can lean
const BIG = 1.5; // how much slower it does all of this when a lot depends on it

export type Hold = { wanted: Vector2; pressing: boolean };

// Asks the brain, which thinks in the background.
export class Mind {
  private worker = new Worker(new URL("./thinking.ts", import.meta.url), { type: "module" });
  private waiting = new Map<number, (answer: never) => void>();
  private asked = 0;

  constructor(private level: Level, private team: Team) {
    this.worker.onmessage = ({ data: { id, answer } }) => {
      this.waiting.get(id)?.(answer as never);
      this.waiting.delete(id);
    };
  }

  kick = (ball: Ball, players: Player[]) =>
    this.ask<Idea[]>({ about: "kick", ball, holder: ball.player ? players.indexOf(ball.player) : -1, players });
  place = (players: Player[], order: Team[]) => this.ask<Point[]>({ about: "place", players, order });
  everyone = (players: Player[], order: Team[]) => this.ask<Player[]>({ about: "everyone", players, order });

  private ask<Answer>(question: Question) {
    const id = ++this.asked;
    this.worker.postMessage({ id, level: this.level, team: this.team, question });
    return new Promise<Answer>((resolve) => this.waiting.set(id, resolve));
  }
}

export class Rival {
  private time = 0;
  private thoughts: Point[] = [];
  private aim: Point | null = null;
  private each = 0; // seconds for each thought
  private slower = 1;

  constructor(readonly level: Level) {}

  // A new turn. It doesn't know what to do yet.
  reset() {
    this.time = 0;
    this.aim = null;
  }

  // Now it does. big: something to take a little longer over.
  decide(ideas: Idea[], ball: Ball, big: boolean) {
    const { shaky, ponders } = LEVELS[this.level];
    const [best, ...others] = ideas;
    this.thoughts = [...others.slice(0, big ? 1 : 2).reverse(), best].map((idea) => idea.direction);
    this.slower = big ? BIG : 1;
    this.each = (ponders * this.slower) / this.thoughts.length;
    // Its hand misses a little, just like yours.
    this.aim = best.direction;
    for (let i = 0; i < 20; i++) {
      const aim = turn(best.direction, bell() * shaky);
      if (!mayKick(ball, aim)) continue;
      this.aim = aim;
      break;
    }
  }

  // Where the hand wants the pencil to lean, in degrees, and whether it is pressing.
  update(dt: number): Hold {
    // Still waiting for an idea? Then hold the pencil still.
    if (this.aim || this.time < ARRIVES) this.time += dt;
    const time = this.time - ARRIVES;
    if (!this.aim || time < 0) return { wanted: new Vector2(), pressing: false };

    const thought = this.thoughts[Math.floor(time / this.each)];
    if (thought) {
      const t = (time % this.each) / this.each;
      return { wanted: opposite(thought, HINT * Math.sin(t * Math.PI) ** 0.7), pressing: false };
    }
    const pressing = time - this.each * this.thoughts.length - LINES_UP;
    if (pressing < 0) return { wanted: new Vector2(), pressing: false };
    return { wanted: opposite(this.aim, FLICK.farthest * Math.min(pressing / (PRESSES * this.slower), 1)), pressing: true };
  }
}

// To send the ball one way, lean the other way.
const opposite = ({ x, z }: Point, degrees: number) => new Vector2(-x, -z).multiplyScalar(degrees);

function turn({ x, z }: Point, degrees: number): Point {
  const angle = (degrees * Math.PI) / 180;
  return { x: x * Math.cos(angle) - z * Math.sin(angle), z: x * Math.sin(angle) + z * Math.cos(angle) };
}

// A random number that is usually near 0, and hardly ever past 3 or -3.
const bell = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.random() * Math.PI * 2);
