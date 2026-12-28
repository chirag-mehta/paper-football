import * as THREE from "three";
import type { Ink } from "./paper";

// A pencil that works through a list of jobs: draw this, rub that out, wait.

const LENGTH = 2.8;
const RADIUS = 0.17;

type Point = { x: number; z: number };
type Job =
  | { kind: "draw" | "rub"; points: Point[]; speed: number; width: number; dashed: boolean }
  | { kind: "wait"; seconds: number }
  | { kind: "run"; action: () => void }
  | { kind: "go"; to: Pose };

type DrawOptions = {
  x?: number;
  z?: number;
  scale?: number;
  speed?: number; // page units per second
  width?: number;
  dashed?: boolean;
};

// Where the pencil is and how it is held.
type Pose = {
  x: number;
  y: number;
  z: number;
  flip: number; // 0 = writing with the tip, 1 = rubbing with the other end
  rest: number; // 0 = held in the air, 1 = lying on the desk
};

// What makes one pencil different from another.
export type PencilStyle = {
  body: string;
  lead: string;
  ink: string; // colour of its marks, as "red,green,blue"
  restZ: number; // where its tip lies when it is put down beside the notebook
  hand?: boolean; // tilt it like it is held in a right hand
};

const mix = THREE.MathUtils.lerp;
const easeInOut = (t: number) => t * t * (3 - 2 * t);

function buildModel(style: PencilStyle) {
  // Built standing up, with the tip at y = 0.
  const model = new THREE.Group();
  const part = (geometry: THREE.BufferGeometry, color: string, y: number, extra = {}) => {
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra }),
    );
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    model.add(mesh);
  };
  const cylinder = (top: number, bottom: number, height: number, sides = 24) =>
    new THREE.CylinderGeometry(top, bottom, height, sides);

  part(cylinder(0.055, 0.012, 0.2), style.lead, 0.1); // graphite
  part(cylinder(RADIUS * 0.96, 0.055, 0.45), "#e3b986", 0.425); // sharpened wood
  part(cylinder(RADIUS, RADIUS, 1.5, 6), style.body, 1.4, { flatShading: true, roughness: 0.4 });
  part(cylinder(RADIUS, RADIUS, 0.34), "#c3c7c9", 2.32, { metalness: 0.5, roughness: 0.35 });
  for (const y of [2.22, 2.32, 2.42]) {
    part(cylinder(RADIUS * 1.08, RADIUS * 1.08, 0.04), "#9da3a6", y, { metalness: 0.5 });
  }
  part(cylinder(RADIUS * 0.94, RADIUS * 0.94, 0.22), "#ec8a8f", 2.6, { roughness: 0.95 }); // rubber
  const cap = new THREE.SphereGeometry(RADIUS * 0.94, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.scale(1, 0.55, 1);
  part(cap, "#ec8a8f", 2.71, { roughness: 0.95 });
  return model;
}

// Turn an SVG path into evenly spaced points.
function toPoints(path: string, x: number, z: number, scale: number): Point[] {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("d", path);
  const length = svg.getTotalLength();
  const steps = Math.max(2, Math.ceil((length * scale) / 0.05));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const p = svg.getPointAtLength((length * i) / steps);
    return { x: x + p.x * scale, z: z + p.y * scale };
  });
}

// A flick is over almost before you see it. These are in seconds.
const SLIP_SECONDS = 0.05; // the tip shooting out from under the finger
const RATTLE_SECONDS = 0.45; // the pencil clattering afterwards

export class Pencil {
  readonly model: THREE.Group;
  private jobs: Job[] = [];
  private resting: Pose;
  private pose: Pose;
  private target: Point | null = null; // go here when there is nothing to draw
  private targetHeight = 0;
  private heldLean: THREE.Vector3 | null = null;
  private lean = new THREE.Vector3(0, 1, 0); // from the tip towards the rubber

  private slipping: { from: Point; direction: Point; length: number; ink: Ink; time: number; drawn: number } | null = null;

  // Progress through the current job
  private travel: { from: Pose; to: Pose; time: number; duration: number } | null = null;
  private started = false;
  private index = 0; // which point we have reached
  private distance = 0;

  // What we are drawing on, and how high it is above the desk
  constructor(
    public surface: { ink: Ink; y: number },
    private style: PencilStyle,
  ) {
    this.model = buildModel(style);
    this.resting = { x: 5.4, y: RADIUS, z: style.restZ, flip: 0, rest: 1 };
    this.pose = { ...this.resting };
    this.place();
  }

  get busy() {
    return this.jobs.length > 0;
  }

  draw(path: string, options: DrawOptions = {}) {
    const { x = 0, z = 0, scale = 1, speed = 7, width = 0.045, dashed = false } = options;
    // Each "M" in a path means "lift the pencil and start somewhere else".
    for (const stroke of path.split(/(?=M)/)) {
      this.jobs.push({ kind: "draw", points: toPoints(stroke, x, z, scale), speed, width, dashed });
    }
  }

  // Scrub back and forth over a rectangle.
  rubOut(x: number, z: number, width: number, height: number, rubber: number, speed: number) {
    const rows = Math.ceil(height / (rubber * 0.42));
    let path = "";
    for (let i = 0; i <= rows; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      path += `${i === 0 ? "M" : "L"}${(side * width) / 2} ${-height / 2 + (height * i) / rows} `;
    }
    this.jobs.push({ kind: "rub", points: toPoints(path, x, z, 1), speed, width: rubber, dashed: false });
  }

  wait(seconds: number) {
    this.jobs.push({ kind: "wait", seconds });
  }
  run(action: () => void) {
    this.jobs.push({ kind: "run", action });
  }
  // Lie down on the desk beside the notebook.
  rest() {
    this.target = null;
    this.heldLean = null;
    this.jobs.push({ kind: "go", to: this.resting });
  }
  // Follow a point on the page whenever there is no job to do.
  aim(x: number, z: number) {
    this.target = { x, z };
    this.targetHeight = 0.35;
    this.heldLean = null;
  }
  // Stand with the tip on the paper, tilted in a chosen direction.
  hold(x: number, z: number, lean: THREE.Vector3) {
    this.target = { x, z };
    this.targetHeight = 0;
    this.heldLean = lean;
  }
  // The finger wins: the tip slips and leaves a short, sudden mark.
  slip(from: Point, direction: Point, length: number, ink: Ink) {
    this.target = null;
    this.slipping = { from, direction, length, ink, time: 0, drawn: 0 };
  }
  // Leave the desk completely.
  leave() {
    this.jobs.push({ kind: "go", to: { x: 17, y: 4, z: -4, flip: 0, rest: 0 } });
    this.run(() => (this.model.visible = false));
  }
  // Wait in the air, off to the side.
  hover() {
    this.jobs.push({ kind: "go", to: { x: 6.5, y: 2.5, z: 0, flip: 0, rest: 0 } });
  }

  // Drop everything and be ready for new jobs, from wherever the pencil is now.
  stop() {
    this.jobs = [];
    this.resetJob();
  }

  // Do every job instantly, for people who prefer less motion.
  finish() {
    for (let i = 0; i < 10000 && this.busy; i++) this.update(1000);
  }

  update(dt: number) {
    if (this.slipping) {
      this.updateSlip(dt);
      return;
    }
    let time = dt;
    while (time > 0 && this.jobs.length > 0) time = this.work(this.jobs[0], time);

    if (!this.busy && this.target) {
      const pull = 1 - Math.exp(-16 * dt); // close most of the gap, at any frame rate
      this.pose.x = mix(this.pose.x, this.target.x, pull);
      this.pose.z = mix(this.pose.z, this.target.z, pull);
      this.pose.y = mix(this.pose.y, this.surface.y + this.targetHeight, pull);
      this.pose.flip = mix(this.pose.flip, 0, pull);
      this.pose.rest = mix(this.pose.rest, 0, pull);
    }
    this.lean.lerp(this.heldLean ?? this.usualLean(), 1 - Math.exp(-16 * dt));
    this.place();
  }

  private updateSlip(dt: number) {
    const slip = this.slipping!;
    const { from, direction, length } = slip;
    slip.time += dt;

    // The mark: heavy where the finger pressed, thin where the tip left the paper.
    const reached = length * Math.min(slip.time / SLIP_SECONDS, 1);
    for (; slip.drawn < reached; slip.drawn += 0.003) {
      const part = slip.drawn / length;
      const sideways = Math.sin(slip.drawn * 31) * 0.006 + 0.05 * part ** 5; // a hook as it lets go
      const x = from.x + direction.x * slip.drawn - direction.z * sideways;
      const z = from.z + direction.z * slip.drawn + direction.x * sideways;
      slip.ink.mark(x, z, mix(0.13, 0.03, part), this.style.ink);
    }

    // The tip jumps past the end of the mark, then the pencil rattles to a stop.
    const after = Math.max(slip.time - SLIP_SECONDS, 0);
    const calm = Math.exp(-after * 9);
    const bounce = Math.abs(Math.sin(after * 26)) * calm;
    const tip = reached + 0.35 * (1 - calm);
    this.pose.x = from.x + direction.x * tip;
    this.pose.z = from.z + direction.z * tip;
    this.pose.y = this.surface.y + bounce * 0.4;
    const fall = 0.42 + 0.5 * calm * Math.cos(after * 30); // how upright it is
    const over = 1.3 * (1 - calm); // it topples sideways, so we can see the mark
    this.lean.set(-direction.x * calm - direction.z * over, fall, -direction.z * calm + direction.x * over);
    this.place();
    if (after > RATTLE_SECONDS) this.slipping = null;
  }

  private usualLean() {
    if (this.style.hand) return new THREE.Vector3(0.6, 0.65, -0.3);
    // Otherwise lean away from the middle of the page so the menu stays readable.
    const x = THREE.MathUtils.clamp(this.pose.x * 0.16 + 0.12, -0.5, 0.55);
    const z = THREE.MathUtils.clamp(this.pose.z * 0.15, -0.45, 0.45);
    return new THREE.Vector3(x, 0.85, z);
  }

  // Spend some time on a job. Returns the time left over.
  private work(job: Job, time: number): number {
    if (job.kind === "wait") {
      job.seconds -= time;
      if (job.seconds > 0) return 0;
      this.nextJob();
      return -job.seconds;
    }
    if (job.kind === "run") {
      this.nextJob();
      job.action();
      return time;
    }

    // First, move to where the job begins.
    if (!this.started) {
      this.started = true;
      const to: Pose =
        job.kind === "go"
          ? job.to
          : { ...job.points[0], y: this.surface.y, flip: job.kind === "rub" ? 1 : 0, rest: 0 };
      const far = Math.hypot(to.x - this.pose.x, to.y - this.pose.y, to.z - this.pose.z);
      const turning = to.flip !== this.pose.flip || to.rest !== this.pose.rest;
      const hurry = job.kind === "draw" ? Math.max(12, job.speed) : 12;
      const duration = Math.max(THREE.MathUtils.clamp(far / hurry, 0.045, 0.6), turning ? 0.45 : 0);
      this.travel = { from: { ...this.pose }, to, time: 0, duration };
    }
    if (this.travel) {
      const t = this.travel;
      t.time += time;
      const progress = Math.min(t.time / t.duration, 1);
      const eased = easeInOut(progress);
      const far = Math.hypot(t.to.x - t.from.x, t.to.z - t.from.z);
      this.pose = {
        x: mix(t.from.x, t.to.x, eased),
        z: mix(t.from.z, t.to.z, eased),
        y: mix(t.from.y, t.to.y, eased) + Math.sin(progress * Math.PI) * Math.min(far * 0.3, 0.8),
        flip: mix(t.from.flip, t.to.flip, eased),
        rest: mix(t.from.rest, t.to.rest, eased),
      };
      if (progress < 1) return 0;
      this.travel = null;
      time = t.time - t.duration;
      if (job.kind === "go") {
        this.nextJob();
        return time;
      }
    }
    if (job.kind === "go") return 0;

    // Then follow the points, leaving marks (or removing them) on the way.
    const spacing = job.kind === "draw" ? 0.004 : job.width * 0.15;
    let reach = job.speed * time;
    while (reach > 0 && this.index < job.points.length - 1) {
      const next = job.points[this.index + 1];
      const dx = next.x - this.pose.x;
      const dz = next.z - this.pose.z;
      const gap = Math.hypot(dx, dz);
      if (gap < 1e-6) {
        this.index++;
        continue;
      }
      const step = Math.min(gap, reach, spacing);
      this.pose.x += (dx / gap) * step;
      this.pose.z += (dz / gap) * step;
      this.distance += step;
      reach -= step;
      if (gap <= step) this.index++;

      if (job.kind === "rub") this.surface.ink.rub(this.pose.x, this.pose.z, job.width);
      else if (!job.dashed || this.distance % 0.26 < 0.15) {
        // A tiny wobble keeps straight lines looking hand drawn.
        const wobble = Math.sin(this.distance * 2.1) * 0.012;
        this.surface.ink.mark(this.pose.x + wobble, this.pose.z - wobble, job.width, this.style.ink);
      }
    }
    if (this.index < job.points.length - 1) return 0;
    this.nextJob();
    return Math.max(reach, 0) / job.speed;
  }

  private nextJob() {
    this.jobs.shift();
    this.resetJob();
  }
  private resetJob() {
    this.travel = null;
    this.started = false;
    this.index = 0;
    this.distance = 0;
  }

  // Put the 3D model where the pose says it is.
  private place() {
    const { x, y, z, flip, rest } = this.pose;
    const direction = this.lean.clone().normalize();
    direction.lerp(new THREE.Vector3(0.08, 0, 1), rest).normalize();

    const axis = new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0.001, 1, 0)).normalize();
    const up = direction.clone().applyAxisAngle(axis, flip * Math.PI);
    const middle = direction.multiplyScalar(LENGTH / 2).add(new THREE.Vector3(x, y, z));
    middle.y += Math.sin(flip * Math.PI) * 1.2; // room to swing round

    this.model.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    this.model.position.copy(middle).addScaledVector(up, -LENGTH / 2);
  }
}
