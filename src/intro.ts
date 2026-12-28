import * as THREE from "three";
import type { Coach } from "./coach";
import { letter, letterWidth, wordWidth } from "./drawings";
import type { Finger } from "./objects/finger";
import { BALL_RADIUS, Football } from "./objects/football";
import { COVER_SCALE, COVER_Y, type Notebook, PAGE_Y } from "./objects/notebook";
import type { Pencil } from "./objects/pencil";
import type { Ruler } from "./objects/ruler";
import type { Sparks } from "./objects/sparks";
import type { Point } from "./rules";
import type { Sound } from "./sound";
import type { View } from "./view";

// The first thing you see is the whole game in one kick. The title is missing a letter.
// A finger presses the pencil, it slips, and the ball rolls up the ruler to become the "o".
// It is nothing without its sound, and browsers keep quiet until the first click. So if it has to,
// it waits for one, with a drawn hand tapping on the pencil.

const TIMES = {
  listen: 0.3, // how long it waits to find out if sound is allowed
  hand: 0.8, // then the hand appears
  settle: 0.5, // a double click must not skip what it just started
  press: 1.05, // seconds of pressing before the pencil slips
  ruler: 0.45, // after the kick
  roll: 0.95,
  rise: 0.25, // after the ball arrives, the camera starts to rise
  risen: 1.35,
};
const TITLE = { scale: 0.075 * COVER_SCALE, width: 0.095 * COVER_SCALE, paper: -3.75 * COVER_SCALE, football: -1.75 * COVER_SCALE };
const WRITING_SPEED = 46; // page units per second
const LEAN = 17; // degrees, just before it slips
const START: Point = { x: 0.7, z: 6 };
const BALL_SIZE = 1.85; // as big as a letter "o" in the title
const MARK = 0.75;

type Things = {
  pencil: Pencil; finger: Finger; notebook: Notebook; ruler: Ruler; sparks: Sparks; sound: Sound; view: View; coach: Coach;
  onGlass: (spot: THREE.Vector3) => { x: number; y: number }; // where something is on the screen, in pixels
};

export class Intro {
  readonly ball = new Football();
  playing = true;
  private step: "waiting" | "writing" | "pressing" | "kicked" | "rolling" | "rising" = "waiting";
  private time = 0;
  private creaked = 0; // how far the pencil had leaned when it last creaked, in degrees
  private gap: Point; // where the missing letter goes
  private direction: Point;
  private length: number;
  private rolled = MARK + BALL_RADIUS * BALL_SIZE;

  // done: called once, when the menu can appear
  constructor(private things: Things, private done: () => void) {
    const { pencil, ruler, sparks, view } = things;
    this.writeWord("Paper", TITLE.paper);
    pencil.finish(); // the first word is already there
    this.gap = { x: this.missingLetter(), z: TITLE.football - 4.9 * TITLE.scale };

    const x = this.gap.x - START.x;
    const z = this.gap.z - START.z;
    this.length = Math.hypot(x, z);
    this.direction = { x: x / this.length, z: z / this.length };

    this.ball.group.scale.set(BALL_SIZE, 1, BALL_SIZE);
    this.ball.group.position.y = COVER_Y + 0.02;
    this.ball.place(START);
    ruler.group.position.y = COVER_Y + 0.01;
    sparks.group.position.y = COVER_Y - PAGE_Y;
    view.risen = 0;
  }

  // Where the second "o" of "Football" goes.
  private missingLetter() {
    const before = letterWidth("F") + letterWidth("o");
    return (before - wordWidth("Football") / 2 + 6) * TITLE.scale;
  }

  private writeWord(word: string, z: number, leaveOut = -1) {
    const { scale, width } = TITLE;
    let x = (-wordWidth(word) * scale) / 2;
    [...word].forEach((character, i) => {
      if (i !== leaveOut) this.things.pencil.draw(letter(character), { x, z, scale, speed: WRITING_SPEED, width });
      x += letterWidth(character) * scale;
    });
  }

  private begin() {
    this.things.coach.stop();
    this.writeWord("Football", TITLE.football, 2);
    this.goTo("writing");
  }

  // Somebody clicked or pressed a key.
  click() {
    if (this.step === "waiting") this.begin();
    else if (this.step !== "writing" || this.time > TIMES.settle) this.finish();
  }

  private goTo(step: Intro["step"]) {
    this.step = step;
    this.time = 0;
  }

  update(dt: number) {
    this.ball.update(dt);
    if (!this.playing) return;
    this.time += dt;
    const { pencil, finger, notebook, ruler, sparks, sound, view, coach, onGlass } = this.things;
    const { direction } = this;
    const along = (distance: number) => ({ x: START.x + direction.x * distance, z: START.z + direction.z * distance });

    if (this.step === "waiting") {
      pencil.hold(START.x, START.z, new THREE.Vector3(0, 1, 0));
      if (this.time > TIMES.hand) {
        coach.tap(dt);
        coach.point(onGlass(pencil.top));
      }
      if (this.time > TIMES.listen && sound.ready) this.begin();
    }

    if (this.step === "writing" && !pencil.busy) this.goTo("pressing");

    if (this.step === "pressing") {
      const pressure = THREE.MathUtils.smoothstep(this.time, 0.35, TIMES.press);
      const angle = LEAN * pressure ** 1.5;
      const tilt = THREE.MathUtils.degToRad(angle) + Math.sin(this.time * 60) * 0.012 * pressure;
      pencil.hold(START.x, START.z, new THREE.Vector3(-direction.x * Math.sin(tilt), Math.cos(tilt), -direction.z * Math.sin(tilt)));
      if (this.time > 0.35 && this.time - dt <= 0.35) sound.grab();
      sound.tension(pressure);
      sound.heart = pressure;
      if (angle > this.creaked + 2.5) {
        this.creaked = angle;
        sound.creak(pressure);
      }
      if (this.time > 0.2) finger.press(pencil.top, view.onScreen(0.8, 0, 0.6), pressure);
      if (this.time > TIMES.press) {
        pencil.slip(START, direction, MARK, notebook.ink, view.onScreen(1, 0, 0));
        finger.letGo();
        this.ball.strike(START, direction, this.rolled);
        sparks.snap(START, 1);
        this.hush();
        sound.kick();
        this.goTo("kicked");
      }
    }

    if (this.step === "kicked" && this.time > TIMES.ruler) {
      pencil.rest();
      ruler.lay(START, direction, this.length);
      sound.ruler();
      sound.gasp();
      this.goTo("rolling");
    }

    if (this.step === "rolling" && this.time > TIMES.roll - TIMES.ruler) {
      const before = this.rolled;
      const left = this.length - this.rolled;
      const speed = Math.min(2 + (this.time - TIMES.roll + TIMES.ruler) * 40, 4 + left * 4, 11);
      this.rolled = Math.min(this.rolled + speed * dt, this.length);
      this.ball.rollTo(along(this.rolled), dt);
      if (Math.floor(this.rolled * 2) > Math.floor(before * 2)) sound.tick(this.rolled);
      if (this.rolled === this.length) {
        sound.thud();
        sound.place();
        sound.cheer();
        sound.drop(); // the music comes in as the title is complete
        this.ball.caught(this.gap, true);
        sparks.snap(this.gap, 2);
        this.goTo("rising");
      }
    }

    if (this.step === "rising") {
      if (this.time > TIMES.rise) ruler.lift();
      const t = THREE.MathUtils.clamp((this.time - TIMES.rise) / (TIMES.risen - TIMES.rise), 0, 1);
      view.risen = t * t * (3 - 2 * t);
      if (t === 1) this.finish();
    }
  }

  private hush() {
    this.things.sound.tension(0);
    this.things.sound.heart = 0;
  }

  // Straight to the menu, for anyone who can't wait.
  finish() {
    if (!this.playing) return;
    if (this.step === "waiting") this.begin();
    this.playing = false;
    this.hush();
    const { pencil, finger, ruler, sparks, sound, view } = this.things;
    if (this.step !== "rising") sound.setMood("menu");
    if (this.step === "writing") {
      pencil.finish();
      pencil.rest();
    } else if (this.step === "pressing") {
      pencil.rest();
    }
    finger.letGo();
    ruler.lift();
    sparks.group.position.y = 0;
    if (this.step !== "rising") this.ball.place(this.gap);
    view.risen = 1;
    this.done();
  }
}
