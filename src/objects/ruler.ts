import * as THREE from "three";
import type { Point } from "../rules";
import { PAGE_WIDTH } from "./paper";

// A see-through plastic ruler. It is laid along the mark from a flick, to find out where the ball went.

const WIDTH = 1.05;
const SIZES = [6, 9, 12, 16]; // page units. We pick the shortest one that reaches.
const SPARE = 0.5; // how far it pokes out past the end of the shot
const HEIGHT = 0.03; // above the page
const LAY_SECONDS = 0.38;
const LIFT_SECONDS = 0.22;
const RINGS_X = -PAGE_WIDTH / 2 + 0.35; // the binding starts here, so try not to lie across it

const mix = THREE.MathUtils.lerp;

export class Ruler {
  readonly group = new THREE.Group();
  private rulers: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[];
  private shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private ruler: Ruler["rulers"][number];
  private place = { x: 0, z: 0, turn: 0 };
  private aside = { x: 0, z: 0 }; // the way it slides in from
  private shown = 0; // 0 = put away, 1 = lying on the page
  private wanted = 0;

  constructor(sharpness: number) {
    const flat = <M extends THREE.Material>(length: number, material: M) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(length, WIDTH), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.z = WIDTH / 2; // the measuring edge runs through the middle of the group
      return mesh;
    };
    this.rulers = SIZES.map((length) =>
      flat(length, new THREE.MeshBasicMaterial({ map: paint(length, sharpness), transparent: true, depthWrite: false })),
    );
    this.shadow = flat(1, new THREE.MeshBasicMaterial({ color: "#3b3428", transparent: true, depthWrite: false }));
    this.shadow.position.y = -HEIGHT / 2;
    for (const ruler of this.rulers) ruler.renderOrder = 2;
    this.shadow.renderOrder = 1;
    this.ruler = this.rulers[0];
    this.group.add(this.shadow, ...this.rulers);
    this.group.visible = false;
  }

  // Lay the edge along a line that starts here and is this long.
  lay(from: Point, direction: Point, length: number) {
    const size = Math.max(0, SIZES.findIndex((s) => s >= length + SPARE * 2));
    const full = length + SPARE * 2 > SIZES[SIZES.length - 1] ? SIZES.length - 1 : size;
    this.ruler = this.rulers[full];
    for (const ruler of this.rulers) ruler.visible = ruler === this.ruler;
    const ruler = SIZES[full];
    this.shadow.scale.x = ruler;

    // Any spare length can stick out in front or behind. Pick whichever keeps off the binding.
    const leftEnd = (middle: number) => from.x + direction.x * middle - (Math.abs(direction.x) * ruler) / 2;
    const ahead = ruler / 2 - SPARE;
    const behind = length + SPARE - ruler / 2;
    const middle = leftEnd(ahead) >= RINGS_X || leftEnd(ahead) >= leftEnd(behind) ? ahead : behind;

    // Keep its body on the side away from the binding, with the numbers the right way round.
    const along = -direction.z >= 0 ? direction : { x: -direction.x, z: -direction.z };
    this.place = {
      x: from.x + direction.x * middle,
      z: from.z + direction.z * middle,
      turn: Math.atan2(-along.z, along.x),
    };
    this.aside = { x: -along.z, z: along.x };
    this.shown = 0;
    this.wanted = 1;
  }

  lift() {
    this.wanted = 0;
  }

  update(dt: number) {
    const seconds = this.wanted ? LAY_SECONDS : LIFT_SECONDS;
    this.shown = THREE.MathUtils.clamp(this.shown + (this.wanted ? dt : -dt) / seconds, 0, 1);
    this.group.visible = this.shown > 0;
    if (!this.group.visible) return;

    // It slides in fast, a bit crooked, and snaps straight against the mark.
    const t = 1 - (1 - this.shown) ** 3;
    const { x, z, turn } = this.place;
    this.group.position.x = x + this.aside.x * 2.2 * (1 - t);
    this.group.position.z = z + this.aside.z * 2.2 * (1 - t);
    this.group.rotation.y = turn - 0.16 * (1 - t);
    this.ruler.position.y = HEIGHT + 0.7 * (1 - t);
    this.ruler.material.opacity = t;
    this.shadow.position.z = WIDTH / 2 + mix(0.4, 0.05, t);
    this.shadow.material.opacity = 0.13 * t;
  }
}

function paint(length: number, sharpness: number) {
  const scale = 128;
  const canvas = document.createElement("canvas");
  canvas.width = length * scale;
  canvas.height = WIDTH * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  const ink = "rgba(38,52,64,0.85)";

  ctx.fillStyle = "rgba(190,222,226,0.34)";
  ctx.fillRect(0, 0, length, WIDTH);
  ctx.fillStyle = "rgba(255,255,255,0.28)"; // light catching the bevel and the far edge
  ctx.fillRect(0, 0, length, 0.3);
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.fillRect(0, WIDTH - 0.05, length, 0.025);
  ctx.strokeStyle = "rgba(60,90,100,0.55)";
  ctx.lineWidth = 0.025;
  ctx.strokeRect(0.0125, 0.0125, length - 0.025, WIDTH - 0.025);

  // Ten small steps for each number, like centimetres.
  ctx.strokeStyle = ctx.fillStyle = ink;
  ctx.font = '0.24px "Patrick Hand"';
  ctx.textAlign = "center";
  const number = 0.5;
  const steps = Math.round(((length - 0.4) / number) * 10);
  for (let i = 0; i <= steps; i++) {
    const x = 0.2 + (i / 10) * number;
    const tall = i % 10 === 0 ? 0.26 : i % 5 === 0 ? 0.19 : 0.12;
    ctx.lineWidth = i % 10 === 0 ? 0.018 : 0.01;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, tall);
    ctx.stroke();
    if (i % 10 === 0) ctx.fillText(String(i / 10), x, 0.5);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = sharpness;
  return texture;
}
