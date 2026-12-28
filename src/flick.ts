import { Vector2 } from "three";
import { type Ball, type Point, attackingEnd } from "./rules";

// How a pencil behaves under a finger. You hold the top and press. Lean it one way, and the tip
// wants to shoot out the other way. It is the same pencil for everybody, the computer too.

export const FLICK = {
  build: 1.3, // seconds of pressing until your finger is pushing as hard as it can
  slips: [27, 10], // how far the pencil can lean before it slips, in degrees: barely pressed, and fully pressed
  surprise: 0.12, // how much that varies, so you never know exactly when. 0 = always the same
  farthest: 24, // the biggest lean your hand can ask for, in degrees
  hand: 200, // how tightly the pencil follows your hand
  sway: 15, // how quickly it stops swaying. Lower = wobblier
  topple: 75, // how much pressing makes a leaning pencil want to fall further
  shake: 1.4, // degrees it trembles when fully pressed
  mark: 0.65, // how long a mark it leaves, in page units
};
export const STUBBORN = 2; // degrees: how far the pencil gives if you lean it the wrong way at a kick-off

// A kick-off goes backwards, so the pencil may only lean forwards. 0 = lean any way you like.
export const onlyLean = ({ restart, team }: Ball) => (restart === "kick-off" ? Math.sign(attackingEnd(team)) : 0);

export class Balance {
  pressure = 0; // from 0 to 1
  lean = new Vector2(); // how the pencil leans, in degrees across the page (x and z), without the trembling
  angle = 0; // how far it leans, trembling and all
  away = new Vector2(1, 0); // and which way
  limit = FLICK.slips[0]; // it slips when it leans farther than this
  private swing = new Vector2(); // how fast the lean is changing
  private luck = 1; // makes it slip a little sooner or later each time
  private time = 0;
  steady = false; // no trembling, for people who prefer less motion

  // A new finger on the pencil.
  hold() {
    this.luck = 1 + (Math.random() - 0.5) * 2 * FLICK.surprise;
  }

  reset() {
    this.pressure = this.time = 0;
    this.lean.set(0, 0);
    this.swing.set(0, 0);
  }

  // wanted: where the hand wants the pencil, in degrees.
  // forward: the only way it may lean, up (-1) or down (1) the page, or 0.
  update(wanted: Vector2, pressing: boolean, forward: number, dt: number) {
    const { lean, swing } = this;
    this.time += dt;
    this.pressure = Math.min(Math.max(this.pressure + (pressing ? dt / FLICK.build : -dt / 0.15), 0), 1);

    // The pencil follows like it is on a spring, and pressing makes it want to fall over.
    // Small steps, so that it behaves the same on slow and fast screens.
    const steps = Math.ceil(dt * 240);
    for (let i = 0; i < steps; i++) {
      const step = dt / steps;
      swing.addScaledVector(wanted.clone().sub(lean), FLICK.hand * step);
      swing.addScaledVector(lean, FLICK.topple * this.pressure * step);
      swing.multiplyScalar(1 - FLICK.sway * step);
      lean.addScaledVector(swing, step);
      if (forward && lean.y * forward < -STUBBORN) {
        lean.y = -STUBBORN * forward;
        swing.y = 0;
      }
    }

    const leaning = lean.clone().add(this.tremble());
    this.angle = leaning.length();
    this.away.copy(leaning).normalize();
    const [barely, fully] = FLICK.slips;
    this.limit = (barely + (fully - barely) * this.pressure) * this.luck;
  }

  get slips() {
    return this.angle > this.limit;
  }

  // It slips exactly opposite to the way it leans at that moment. There is no hidden luck in that.
  get direction(): Point {
    return { x: -this.away.x, z: -this.away.y };
  }

  // Your hand trembles more as you press harder.
  private tremble() {
    if (this.steady) return new Vector2();
    const t = this.time;
    return new Vector2(
      Math.sin(t * 61) * 0.6 + Math.sin(t * 23 + 1) * 0.4,
      Math.sin(t * 53 + 2) * 0.6 + Math.sin(t * 29) * 0.4,
    ).multiplyScalar(FLICK.shake * this.pressure ** 2);
  }
}
