import type { Vector2 } from "three";
import { type Ball, type Player, type Point, attackingEnd, mayKick, shoot } from "./rules";
import { easeInOut } from "./view";

// When someone doesn't know what to do, a drawn hand shows them, right there on the page. It uses
// the real pencil and the real players, so there is nothing to read and nothing to translate.

export const LESSON = {
  newcomer: 3, // seconds before it helps someone who has never done this
  stuck: 11, // and someone who has
  still: 1.2, // while placing players, the mouse must rest this long first
  lean: 17, // how far it leans the pencil, in degrees. Not enough to slip
  learned: 3, // kicks, until you know how it works
};
const KICK = { grab: 0.55, pull: [0.75, 1.6], letGo: 2.2, gone: 2.6, again: 3.8 }; // seconds
const TAP = { down: 0.7, up: 1, again: 1.7 };
const PLACE = { lift: 0.4, carry: [0.6, 1.5], click: 1.7, gone: 2.3, again: 3.4 };

const between = (time: number, from: number, to: number) => easeInOut(Math.min(Math.max((time - from) / (to - from), 0), 1));

export class Coach {
  still = false; // for people who prefer less motion: one picture, instead of a little film
  soon = false; // someone asked for help, so don't wait
  onStuck = () => {};
  shows = 0; // how often it has shown this one, on this turn
  private time = 0;
  showing = false;
  aside = 0; // from 0 to 1: how far your own big finger should get out of the way
  private box = document.querySelector<HTMLDivElement>("#pointer")!;

  update(dt: number) {
    this.aside += ((this.showing ? 1 : 0) - this.aside) * (1 - Math.exp(-7 * dt));
  }

  // A new turn: start counting again.
  rest() {
    this.shows = 0;
    this.stop();
  }

  stop() {
    this.time = 0;
    this.showing = false;
    this.box.classList.remove("here", "holding");
  }

  // How to kick: hold the top of the pencil and pull it back. lean and arrow go from 0 to 1.
  kick(waited: number, delay: number, dt: number) {
    if (!this.wait(waited, delay, KICK.again, dt)) return null;
    const t = this.still ? KICK.pull[1] : this.time;
    const leaving = between(t, KICK.letGo, KICK.gone);
    this.box.classList.toggle("here", t < KICK.letGo);
    this.box.classList.toggle("holding", t > KICK.grab);
    const lean = between(t, KICK.pull[0], KICK.pull[1]) * (1 - leaving);
    return { lean, arrow: between(t, KICK.pull[0] + 0.15, KICK.pull[1] + 0.1), fade: 1 - leaving };
  }

  // How to place a player: carry them from the margin onto the pitch. carried goes from 0 to 1.
  place(waited: number, delay: number, dt: number) {
    if (!this.wait(waited, delay, PLACE.again, dt)) return null;
    const t = this.still ? PLACE.click : this.time;
    this.box.classList.toggle("here", t < PLACE.gone);
    this.box.classList.toggle("holding", t > PLACE.click && t < PLACE.click + 0.25);
    return { carried: between(t, PLACE.carry[0], PLACE.carry[1]), carrying: t > PLACE.lift && t < PLACE.gone };
  }

  // Click here: the hand taps, again and again.
  tap(dt: number) {
    this.time += dt;
    const t = this.time % TAP.again;
    this.box.classList.add("here");
    this.box.classList.toggle("holding", !this.still && t > TAP.down && t < TAP.up);
  }

  // Put the tip of the drawn finger here, in the page's pixels.
  point({ x, y }: Pick<Vector2, "x" | "y">) {
    this.box.style.transform = `translate(${x}px, ${y}px)`;
  }

  private wait(waited: number, delay: number, length: number, dt: number) {
    if (waited < (this.soon ? 0.5 : delay)) {
      if (this.showing) this.stop();
      return false;
    }
    this.time += dt;
    if (!this.showing || this.time > length) {
      this.showing = true;
      this.time = 0;
      this.shows++;
      if (this.shows > 1) this.onStuck(); // it didn't help the first time
    }
    return true;
  }
}

// Which way would make sense? To a teammate nearby, or at the goal if there is a chance.
export function goodIdea(ball: Ball, players: Player[], chance: boolean): Point {
  const ahead = towards(ball, { x: 0, z: attackingEnd(ball.team) * 4.9 });
  if (chance && mayKick(ball, ahead)) return ahead;
  const passes = players
    .filter((p) => p.team === ball.team && p !== ball.player && !p.keeper)
    .map((p) => ({ p, far: Math.hypot(p.x - ball.x, p.z - ball.z), direction: towards(ball, p) }))
    .filter(({ p, direction }) => {
      if (!mayKick(ball, direction)) return false;
      const { result } = shoot(ball, direction, players);
      return result.kind !== "goal" && result.ball.player === p;
    })
    .sort((a, b) => a.far - b.far);
  return passes[0]?.direction ?? (mayKick(ball, ahead) ? ahead : towards(ball, { x: 0, z: 0 }, { x: 0, z: -ahead.z }));
}

function towards(from: Point, to: Point, otherwise: Point = { x: 0, z: 1 }): Point {
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  return far < 0.01 ? otherwise : { x: (to.x - from.x) / far, z: (to.z - from.z) / far };
}
