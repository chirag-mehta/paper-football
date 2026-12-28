import * as THREE from "three";
import type { Point } from "../rules";

// The ball: a little football drawn in pencil. It sits right on top of whoever has it, shoots off
// when the pencil slips, and then rolls along the edge of the ruler. It is a drawing, so it
// stays flat on the paper. Only throws and corners peel off the page and fly.

export const BALL_RADIUS = 0.27; // just big enough to cover a player's mark
const TURN = 2.2; // page units for one full roll
const STAGES = 16; // drawings for one full roll, like a flipbook
const STRIKE_SECONDS = 0.11;
const SQUASH_SECONDS = 0.16;
const APPEAR_SECONDS = 0.2;
const EDGE = 1.15; // room around the ball for untidy lines
const PAPER = "#f6f0e0"; // the same as the page
const GRAPHITE = "52,50,58"; // the same as the pitch
type Dot = [x: number, y: number];

let drawings: THREE.Texture[] | null = null; // drawn once, and shared by every ball

// The same ball, for somewhere else on the screen. edge: how much wider the picture is than the ball.
export function ballPicture() {
  drawings ??= Array.from({ length: STAGES }, (_, i) => drawBall((i / STAGES) * Math.PI * 2));
  return { canvas: drawings[0].image as HTMLCanvasElement, edge: EDGE };
}

export class Football {
  readonly group = new THREE.Group();
  private aimed = new THREE.Group(); // points the way it is going, so it squashes along that line
  private drawing: THREE.Mesh<THREE.CircleGeometry, THREE.MeshLambertMaterial>;
  private stages = (drawings ??= Array.from({ length: STAGES }, (_, i) => drawBall((i / STAGES) * Math.PI * 2)));
  private rolled = 0;
  private streaks = new THREE.Group();
  private streakInk = new THREE.MeshBasicMaterial({ color: "#34323a", transparent: true, depthWrite: false });
  private heading = 0;
  private speed = 0;
  private squashed = { amount: 0, time: 1 };
  private strikes: { from: Point; direction: Point; distance: number; time: number } | null = null;
  private slide: { from: Point; to: Point; time: number } | null = null;
  private size = 1;
  private shown = true;
  private height = 0; // above the page
  private shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private net: { to: Point; from: Point; time: number } | null = null;

  constructor() {
    this.drawing = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_RADIUS * EDGE, 48),
      new THREE.MeshLambertMaterial({ map: this.stages[0], transparent: true, depthWrite: false }),
    );
    this.drawing.rotation.x = -Math.PI / 2;
    this.drawing.receiveShadow = true;
    this.drawing.renderOrder = 3; // on top of the see-through ruler, so it is never cut in half
    for (const side of [-1, 1]) {
      const streak = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.025), this.streakInk);
      streak.rotation.x = -Math.PI / 2;
      streak.position.z = side * BALL_RADIUS * 0.55;
      this.streaks.add(streak);
    }
    this.aimed.add(this.drawing, this.streaks);
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(BALL_RADIUS, 32),
      new THREE.MeshBasicMaterial({ color: "#3b3428", transparent: true, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.004;
    this.group.add(this.shadow, this.aimed);
    this.group.visible = false;
  }

  // Draw it here. If it was somewhere else, it is drawn anew.
  place({ x, z }: Point) {
    const { position } = this.group;
    if (!this.shown || !this.group.visible || Math.hypot(position.x - x, position.z - z) > 0.05) this.size = 0;
    this.group.visible = this.shown = true;
    this.strikes = this.slide = this.net = null;
    this.height = 0;
    position.x = x;
    position.z = z;
    this.speed = 0;
  }

  // The pencil hits it.
  strike(from: Point, direction: Point, distance: number) {
    this.strikes = { from, direction, distance, time: 0 };
    this.heading = Math.atan2(-direction.z, direction.x);
    this.squash(0.2);
  }

  // Move along its line, rolling as it goes.
  rollTo({ x, z }: Point, dt: number) {
    const { position } = this.group;
    const step = Math.hypot(x - position.x, z - position.z);
    this.rolled += step;
    this.drawing.material.map = this.stages[Math.floor((this.rolled / TURN) * STAGES) % STAGES];
    this.speed = step / Math.max(dt, 0.001);
    position.x = x;
    position.z = z;
  }

  // Through the air. height: above the page.
  flyTo(spot: Point, height: number, dt: number) {
    this.strikes = null;
    this.rollTo(spot, dt);
    this.height = height;
  }
  // Turn it to face the way it will fly.
  face(direction: Point) {
    this.heading = Math.atan2(-direction.z, direction.x);
    this.squash(0.2);
  }
  // It hits the back of the net, which gives and then pushes it back.
  hitNet(direction: Point) {
    const { x, z } = this.group.position;
    this.squash(0.3);
    this.speed = 0;
    this.net = { from: { x, z }, to: { x: x + direction.x * 0.3, z: z + direction.z * 0.3 }, time: 0 };
  }

  // Somebody has it: it thumps into them, and settles on top of them.
  caught(to: Point, hard: boolean) {
    this.squash(hard ? 0.28 : 0.15);
    this.height = 0;
    this.slide = { from: { x: this.group.position.x, z: this.group.position.z }, to, time: 0 };
    this.speed = 0;
  }

  stop() {
    this.speed = 0;
  }
  rubOut() {
    this.shown = false;
  }

  private squash(amount: number) {
    this.squashed = { amount, time: 0 };
  }

  update(dt: number) {
    if (!this.group.visible) return;
    if (this.strikes) {
      const { from, direction, distance } = this.strikes;
      this.strikes.time += dt;
      const t = Math.min(this.strikes.time / STRIKE_SECONDS, 1);
      const along = distance * (1 - (1 - t) ** 2);
      this.rollTo({ x: from.x + direction.x * along, z: from.z + direction.z * along }, dt);
      if (t === 1) {
        this.strikes = null;
        this.speed = 0;
      }
    }
    if (this.slide) {
      const { from, to } = this.slide;
      this.slide.time += dt;
      const t = Math.min(this.slide.time / 0.13, 1);
      this.group.position.x = THREE.MathUtils.lerp(from.x, to.x, t);
      this.group.position.z = THREE.MathUtils.lerp(from.z, to.z, t);
      if (t === 1) this.slide = null;
    }

    if (this.net) {
      const { from, to } = this.net;
      this.net.time += dt;
      const give = Math.exp(-this.net.time * 7) * Math.sin(Math.min(this.net.time * 16, Math.PI * 3)) * 0.8
        + 0.35 * (1 - Math.exp(-this.net.time * 14));
      this.group.position.x = THREE.MathUtils.lerp(from.x, to.x, give);
      this.group.position.z = THREE.MathUtils.lerp(from.z, to.z, give);
    }
    this.aimed.position.y = this.height;
    this.shadow.visible = this.height > 0.02;
    this.shadow.position.x = this.height * 0.3; // the sun is on the left
    this.shadow.position.z = this.height * 0.2;
    this.shadow.material.opacity = 0.32 / (1 + this.height * 0.5);

    this.squashed.time += dt;
    const press = this.squashed.amount * Math.cos(Math.min(this.squashed.time / SQUASH_SECONDS, 1) * Math.PI * 1.5)
      * Math.max(1 - this.squashed.time / SQUASH_SECONDS, 0); // in, a little out, and still
    this.size = THREE.MathUtils.clamp(this.size + (this.shown ? dt : -dt) / APPEAR_SECONDS, 0, 1);
    const size = this.size * (2 - this.size) * (1 + 0.25 * Math.sin(this.size * Math.PI));
    this.aimed.rotation.y = this.heading;
    this.aimed.scale.set((1 - press) * size || 0.001, 1, (1 + press * 0.7) * size || 0.001);

    const fast = THREE.MathUtils.clamp((this.speed - 2) / 6, 0, 1);
    this.streaks.visible = fast > 0;
    this.streaks.scale.x = 0.15 + fast * 0.3;
    this.streaks.position.x = -BALL_RADIUS * 1.25 - this.streaks.scale.x / 2;
    this.streakInk.opacity = fast * 0.55;
  }
}

// The corners of the 12 black patches of a real football, on a ball of size 1 lying on the page.
// "up" points at us. The patches sit where the points of an icosahedron would be.
type Spot = { along: number; across: number; up: number };
const mixSpots = (a: Spot, b: Spot, t: number): Spot => {
  const along = a.along + (b.along - a.along) * t;
  const across = a.across + (b.across - a.across) * t;
  const up = a.up + (b.up - a.up) * t;
  const size = Math.hypot(along, across, up);
  return { along: along / size, across: across / size, up: up / size };
};
const PATCHES: Spot[] = [1, -1].flatMap((side) => [
  { along: 0, across: 0, up: side },
  ...[0, 1, 2, 3, 4].map((i) => {
    const angle = ((i * 72 + (side === 1 ? 0 : 36) + 11) * Math.PI) / 180;
    const wide = 2 / Math.sqrt(5);
    return { along: Math.cos(angle) * wide, across: Math.sin(angle) * wide, up: side / Math.sqrt(5) };
  }),
]);
const isNextTo = (a: Spot, b: Spot) => {
  const dot = a.along * b.along + a.across * b.across + a.up * b.up;
  return dot > 0.4 && dot < 0.5;
};

// One stage of a ball rolling to the right, seen from above. What is on top moves forward and
// disappears under the front, and new patches come up from the back.
// It is drawn like everything else on the page: small grains of graphite, along untidy lines.
function drawBall(rolled: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const px = 128 / (BALL_RADIUS * EDGE);
  ctx.translate(128, 128);
  ctx.scale(px, px); // from here on, in page units
  const r = BALL_RADIUS;
  const loose = (amount: number) => (Math.random() - 0.5) * amount;

  // The paper is rubbed clean underneath, to hide the player.
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.98, 0, Math.PI * 2);
  ctx.fill();

  const grain = (x: number, y: number, width: number) => {
    const spread = width * 0.5;
    ctx.fillStyle = `rgba(${GRAPHITE},${0.25 + Math.random() * 0.4})`;
    ctx.beginPath();
    ctx.arc(x + loose(spread * 1.5), y + loose(spread * 1.5), spread * (0.2 + Math.random() * 0.28), 0, Math.PI * 2);
    ctx.fill();
  };
  const line = ([x1, y1]: Dot, [x2, y2]: Dot, width: number) => {
    const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.0022);
    for (let i = 0; i <= steps; i++) grain(x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps, width);
  };

  const turn = ({ along, across, up }: Spot): Spot => ({
    along: along * Math.cos(rolled) + up * Math.sin(rolled),
    across,
    up: up * Math.cos(rolled) - along * Math.sin(rolled),
  });
  // Where we see it. Anything past the edge is pulled back to the edge.
  const seen = ({ along, across, up }: Spot): Dot => {
    const size = (0.9 * r) / (up < 0 ? Math.hypot(along, across) : 1);
    return [along * size, across * size];
  };

  // Shade a patch the way a kid does: back and forth, a bit over the edges, with gaps.
  const scribble = (corners: Dot[]) => {
    const slant = -0.8;
    const cos = Math.cos(slant);
    const sin = Math.sin(slant);
    const turned = corners.map(([x, y]) => [x * cos + y * sin, y * cos - x * sin]);
    const top = Math.min(...turned.map(([, y]) => y));
    const bottom = Math.max(...turned.map(([, y]) => y));
    let last: Dot | null = null;
    for (let y = top + 0.006, i = 0; y < bottom; y += 0.021, i++) {
      const crossings = turned.flatMap(([x1, y1], c) => {
        const [x2, y2] = turned[(c + 1) % turned.length];
        return y1 > y !== y2 > y ? [x1 + ((x2 - x1) * (y - y1)) / (y2 - y1)] : [];
      });
      if (crossings.length < 2) continue;
      const x = (i % 2 ? Math.max(...crossings) : Math.min(...crossings)) + loose(0.012);
      const next: Dot = [x * cos - y * sin, y * cos + x * sin];
      if (last) line(last, next, 0.034);
      last = next;
    }
  };

  // Twice around, not quite meeting, like the players
  for (const [size, start] of [[0.95, -20], [0.9, 35]]) {
    for (let a = 0; a < 372; a += 0.45) {
      const angle = ((start + a) * Math.PI) / 180;
      const distance = r * (size + Math.sin((a / 180) * Math.PI * 2 + start) * 0.02 + a * 0.00008);
      grain(Math.cos(angle) * distance, Math.sin(angle) * distance, 0.036);
    }
  }
  const patches = PATCHES.map(turn);
  patches.forEach((patch, i) => {
    const angle = (spot: Spot) => {
      const [x, y] = seen(spot);
      const [middleX, middleY] = seen(patch);
      return Math.atan2(y - middleY, x - middleX);
    };
    const neighbours = patches.filter((other) => isNextTo(patch, other));
    if (patch.up > -0.12) {
      const corners = neighbours.map((other) => mixSpots(patch, other, 0.36)).sort((a, b) => angle(a) - angle(b));
      scribble(corners.map(seen));
    }
    for (const other of neighbours) {
      if (patches.indexOf(other) < i) continue; // draw each seam once
      for (let t = 0.33; t < 0.67; t += 0.008) {
        const spot = mixSpots(patch, other, t);
        if (spot.up > 0.08) grain(...seen(spot), 0.028);
      }
    }
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
