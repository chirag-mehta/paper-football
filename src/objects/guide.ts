import * as THREE from "three";
import {
  BOX_DEPTH, BOX_WIDTH, CENTRE_RADIUS, GOAL_WIDTH, PITCH_HEIGHT, PITCH_WIDTH, PLAYER_RADIUS,
  ORDER, type Team,
} from "../rules";
import { PAGE_HEIGHT, PAGE_WIDTH, makeCanvas } from "./paper";

// Help printed on the page: which goal is whose, and where players can't go.

export const TEAM_COLORS: Record<Team, string> = { 1: "#2f66c4", 2: "#d2402f" };

// Players still to be placed wait in the margin, next to the half their team defends.
const BENCH = { x: 4.45, first: 0.9, gap: 0.78 };
export const benchSpot = (team: Team, number: number) => ({
  x: BENCH.x,
  z: (BENCH.first + number * BENCH.gap) * (team === 1 ? 1 : -1),
});

// The outline of a player: a circle for team 1, a cross for team 2.
export function outline(team: Team, material: THREE.Material) {
  const shape = new THREE.Group();
  shape.rotation.x = -Math.PI / 2;
  if (team === 1) {
    shape.add(new THREE.Mesh(new THREE.RingGeometry(PLAYER_RADIUS - 0.03, PLAYER_RADIUS + 0.03, 40), material));
    return shape;
  }
  for (const angle of [Math.PI / 4, -Math.PI / 4]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.06), material);
    line.rotation.z = angle;
    shape.add(line);
  }
  return shape;
}

// A see-through sheet the size of the page that we can paint on.
class Overlay {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private texture: THREE.CanvasTexture;
  private ctx = makeCanvas();
  target = 0; // the opacity it is fading towards

  constructor(y: number, sharpness: number) {
    this.texture = new THREE.CanvasTexture(this.ctx.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = sharpness;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(PAGE_WIDTH, PAGE_HEIGHT),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, opacity: 0, depthWrite: false }),
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = y;

    // From here on, paint in page units with (0, 0) in the middle.
    const px = this.ctx.canvas.width / PAGE_WIDTH;
    this.ctx.setTransform(px, 0, 0, px, this.ctx.canvas.width / 2, this.ctx.canvas.height / 2);
  }

  paint(painter: (ctx: CanvasRenderingContext2D) => void) {
    this.ctx.save();
    painter(this.ctx);
    this.ctx.restore();
    this.texture.needsUpdate = true;
  }

  update(dt: number) {
    const { material } = this.mesh;
    material.opacity = THREE.MathUtils.damp(material.opacity, this.target, 6, dt);
  }
}

export class Guide {
  readonly group = new THREE.Group();
  private names: Overlay;
  private blocked: Overlay;
  private farHalf: Overlay; // out of bounds at a kick-off
  private refusing = 0; // from 0 to 1: how hard someone is trying to kick off the wrong way
  private time = 0;
  // The preview under the mouse
  private ghostMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8 });
  private ghosts = { 1: outline(1, this.ghostMaterial), 2: outline(2, this.ghostMaterial) };
  // The players waiting in the margin, in the order they go on
  private bench = ORDER.map((team, i) => {
    const material = new THREE.MeshBasicMaterial({ color: TEAM_COLORS[team], transparent: true, opacity: 0 });
    const home = benchSpot(team, ORDER.slice(0, i).filter((t) => t === team).length);
    const shape = outline(team, material);
    shape.position.set(home.x, 0.02, home.z);
    return { shape, material, home };
  });
  private benchOpen = false;
  private placed = 0;
  private next = -1; // whose turn it is to go on, or -1
  private inHand = false; // has the mouse picked them up?
  private turnArrows = new TurnArrows();
  private wayOut = new WayOut();
  turnedBefore = false; // they know how to turn the view, so there is no need to point it out
  still = false; // for people who prefer less motion

  constructor(sharpness: number) {
    this.names = new Overlay(0.002, sharpness);
    this.blocked = new Overlay(0.006, sharpness);
    this.farHalf = new Overlay(0.006, sharpness);
    this.group.add(this.names.mesh, this.blocked.mesh, this.farHalf.mesh);
    this.group.add(this.ghosts[1], this.ghosts[2], ...this.bench.map(({ shape }) => shape));
    this.group.add(this.turnArrows.mesh, this.wayOut.mesh);
    this.preview(null);
    this.paintBlocked();
    this.paintFarHalf();
  }

  // Write each player's name in the margin, just right of the goal they defend.
  show(names: Record<Team, string>) {
    const left = GOAL_WIDTH / 2 + 0.2;
    const room = PITCH_WIDTH / 2 - left;
    this.names.paint((ctx) => {
      ctx.textBaseline = "middle";
      for (const team of [1, 2] as Team[]) {
        ctx.font = '0.46px "Patrick Hand"';
        const size = Math.min(0.46, (0.46 * room) / ctx.measureText(names[team]).width); // shrink long names
        ctx.font = `${size}px "Patrick Hand"`;
        ctx.fillStyle = TEAM_COLORS[team];
        ctx.fillText(names[team], left, (team === 1 ? 1 : -1) * (PITCH_HEIGHT / 2 + 0.3));
      }
    });
    this.names.target = 1;
    this.blocked.target = 1;
  }

  // Show where the next player would stand.
  preview(spot: { x: number; z: number; team: Team; allowed: boolean } | null) {
    this.inHand = spot !== null;
    for (const team of [1, 2] as Team[]) this.ghosts[team].visible = spot?.team === team;
    if (!spot) return;
    this.ghosts[spot.team].position.set(spot.x, 0.02, spot.z);
    this.ghostMaterial.color.set(spot.allowed ? TEAM_COLORS[spot.team] : "#8a858c");
  }

  // Who has left the margin, and who goes on next (-1 for nobody).
  showBench(placed: number, next: number) {
    this.benchOpen = true;
    this.placed = placed;
    this.next = next;
  }

  finishPlacing() {
    this.blocked.target = 0;
    this.benchOpen = false;
    this.preview(null);
  }

  private updateBench(dt: number) {
    this.bench.forEach(({ shape, material, home }, i) => {
      // An empty place stays behind, so you can see how many have gone and how many are left.
      const gone = i < this.placed || (i === this.next && this.inHand);
      const next = i === this.next && !gone;
      const opacity = !this.benchOpen ? 0 : gone ? 0.14 : next ? 1 : 0.8;
      material.opacity = THREE.MathUtils.damp(material.opacity, opacity, 12, dt);
      shape.scale.setScalar(THREE.MathUtils.damp(shape.scale.x, next ? 1.7 : 1, 12, dt));
      // The next player keeps running towards the pitch: put me on!
      const eager = next && !this.still ? (0.5 - 0.5 * Math.cos(this.time * 3.4)) * 0.95 : 0;
      shape.position.x = THREE.MathUtils.damp(shape.position.x, home.x - eager, 14, dt);
    });
  }

  // At a kick-off, shade the half you can't play into. null = no kick-off.
  kickOff(team: Team | null) {
    this.farHalf.target = team ? 1 : 0;
    this.refusing = 0;
    if (team) this.farHalf.mesh.rotation.z = team === 1 ? 0 : Math.PI; // painted for team 1, turned round for team 2
  }

  // The shading shakes its head when you try to kick off the wrong way.
  refuse(amount: number) {
    this.refusing = amount;
  }

  // Two arrows round the ball: you can turn the view. null = not now.
  turn(ball: { x: number; z: number } | null, heading = 0, turning = false) {
    const { mesh } = this.turnArrows;
    this.turnArrows.target = !ball ? 0 : turning ? 0.85 : this.turnedBefore ? 0.28 : 0.7;
    if (!ball) return;
    // Until someone tries it, they sway, to show what they do.
    const sway = this.turnedBefore || turning || this.still ? 0 : Math.sin(this.time * 2.2) * 0.13;
    mesh.position.set(ball.x, 0.012, ball.z);
    mesh.rotation.set(-Math.PI / 2, 0, heading + sway);
  }

  // An arrow out of the ball: this is the way it will go. null = no arrow.
  // long goes from 0 to 1. It is always short, because the rest of the way is for you to judge.
  way(ball: { x: number; z: number } | null, direction = { x: 0, z: 1 }, long = 0, opacity = 1, team: Team = 1) {
    this.wayOut.show(ball, direction, long, opacity, TEAM_COLORS[team]);
  }

  update(dt: number) {
    this.time += dt;
    this.turnArrows.update(dt);
    this.names.update(dt);
    this.blocked.update(dt);
    this.farHalf.update(dt);
    this.updateBench(dt);
    this.farHalf.mesh.position.x = Math.sin(this.time * 32) * 0.07 * this.refusing;
  }

  // Diagonal pencil shading over the areas that must stay clear
  private paintBlocked() {
    this.blocked.paint((ctx) => {
      const boxX = BOX_WIDTH / 2;
      const goalLine = PITCH_HEIGHT / 2;
      ctx.beginPath();
      ctx.arc(0, 0, CENTRE_RADIUS, 0, Math.PI * 2);
      ctx.rect(-boxX, -goalLine, BOX_WIDTH, BOX_DEPTH);
      ctx.rect(-boxX, goalLine - BOX_DEPTH, BOX_WIDTH, BOX_DEPTH);
      ctx.clip();
      shade(ctx, 0.3, 0.17);
    });
  }

  private paintFarHalf() {
    this.farHalf.paint((ctx) => {
      ctx.beginPath();
      ctx.rect(-PITCH_WIDTH / 2, -PITCH_HEIGHT / 2, PITCH_WIDTH, PITCH_HEIGHT / 2);
      ctx.clip();
      ctx.fillStyle = "rgba(60,56,66,0.16)";
      ctx.fill();
      shade(ctx, 0.5, 0.2);
    });
  }
}

// A pencil arrow on either side of the ball, on the side nearest to you.
const ARROWS = { radius: 1.75, from: 0.42, to: 1.12, head: 0.24, size: 4.4, pixels: 512 };

class TurnArrows {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  target = 0; // the opacity they are fading towards

  constructor() {
    const { size, pixels, radius, from, to, head } = ARROWS;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = pixels;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(pixels / size, 0, 0, pixels / size, pixels / 2, pixels / 2);
    ctx.strokeStyle = "#3a383f";
    ctx.lineCap = ctx.lineJoin = "round";
    for (const side of [-1, 1]) {
      const at = (angle: number, r = radius) => [Math.sin(angle) * r * side, Math.cos(angle) * r] as const;
      // Drawn twice, slightly off, like everything else on this page.
      for (const [off, width] of [[0, 0.06], [0.035, 0.035]]) {
        ctx.lineWidth = width;
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) ctx.lineTo(...at(from + ((to - from) * i) / 12, radius + off * Math.sin(i * 0.7)));
        ctx.moveTo(...at(to - head / radius, radius - head * 0.75));
        ctx.lineTo(...at(to + off * 0.5));
        ctx.lineTo(...at(to - head / radius, radius + head * 0.75));
        ctx.stroke();
      }
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false }),
    );
    this.mesh.visible = false;
  }

  update(dt: number) {
    const { material } = this.mesh;
    material.opacity = THREE.MathUtils.damp(material.opacity, this.target, 8, dt);
    this.mesh.visible = material.opacity > 0.01;
  }
}

// One bold arrow in the colour of the team. It starts next to the ball.
const WAY = { gap: 0.36, length: 2.5, width: 0.15, head: 0.4 };

class WayOut {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private drawn = -1;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.mesh.position.y = 0.014;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
  }

  show(ball: { x: number; z: number } | null, direction: { x: number; z: number }, long: number, opacity: number, color: string) {
    const { mesh } = this;
    mesh.visible = ball !== null && long > 0.05 && opacity > 0.01;
    if (!ball || !mesh.visible) return;
    mesh.position.set(ball.x, mesh.position.y, ball.z);
    mesh.rotation.y = Math.atan2(-direction.z, direction.x);
    mesh.material.color.set(color);
    mesh.material.opacity = opacity * 0.9;
    if (Math.abs(long - this.drawn) < 0.005) return;
    this.drawn = long;
    mesh.geometry.dispose();
    mesh.geometry = arrow(WAY.length * long);
  }
}

// Flat on the page, pointing along x, with edges that are not quite straight.
function arrow(length: number) {
  const { gap, width, head } = WAY;
  const neck = gap + Math.max(length - head, 0.02);
  const size = Math.min(1, length / head);
  const wobble = (x: number) => Math.sin(x * 9) * 0.012;
  const steps = Array.from({ length: 9 }, (_, i) => gap + ((neck - gap) * i) / 8);
  const shape = new THREE.Shape();
  shape.moveTo(gap, width * 0.32);
  for (const x of steps) shape.lineTo(x, width * 0.5 + wobble(x));
  shape.lineTo(neck - 0.05 * size, 0.29 * size);
  shape.lineTo(neck + head * size, 0.01);
  shape.lineTo(neck - 0.03 * size, -0.28 * size);
  for (const x of steps.reverse()) shape.lineTo(x, -width * 0.5 + wobble(x + 1));
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

// Diagonal pencil lines
function shade(ctx: CanvasRenderingContext2D, darkness: number, gap: number) {
  ctx.strokeStyle = `rgba(60,56,66,${darkness})`;
  ctx.lineWidth = 0.025;
  ctx.beginPath();
  for (let x = -PAGE_WIDTH * 2; x < PAGE_WIDTH * 2; x += gap) {
    ctx.moveTo(x, -PAGE_HEIGHT / 2);
    ctx.lineTo(x + PAGE_HEIGHT, PAGE_HEIGHT / 2);
  }
  ctx.stroke();
}
