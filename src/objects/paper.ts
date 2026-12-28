import * as THREE from "three";

// The notebook page the game is played on. It has two layers:
//   1. the paper itself (ruled lines, holes), painted once
//   2. the ink: see-through pencil marks we can draw on and rub out
//
// Positions on the page are in "page units": x goes left to right, z goes top
// to bottom, and (0, 0) is the middle.

export const PAGE_WIDTH = 11;
export const PAGE_HEIGHT = 15.5;
export const LINE_GAP = 0.5;
export const RING_GAP = 0.4; // between the holes of the wire binding

const PIXELS_PER_UNIT = 150;
const W = PAGE_WIDTH * PIXELS_PER_UNIT;
const H = PAGE_HEIGHT * PIXELS_PER_UNIT;

export function makeCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  return canvas.getContext("2d")!;
}

function paintPaper() {
  const ctx = makeCanvas();
  const px = PIXELS_PER_UNIT;

  ctx.fillStyle = "#f6f0e0";
  ctx.fillRect(0, 0, W, H);

  // Paper grain
  for (let i = 0; i < 40000; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? "rgba(120,95,60,0.05)" : "rgba(255,255,255,0.22)";
    ctx.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 4, 1 + Math.random());
  }

  // Blue ruled lines and the red margin
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(84,132,190,0.5)";
  for (let z = 1; z < PAGE_HEIGHT - 0.2; z += LINE_GAP) {
    ctx.beginPath();
    ctx.moveTo(0, z * px);
    ctx.lineTo(W, z * px);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(210,80,80,0.55)";
  ctx.beginPath();
  ctx.moveTo(0.85 * px, 0);
  ctx.lineTo(0.85 * px, H);
  ctx.stroke();

  // Holes for the wire binding
  ctx.fillStyle = "#8d8371";
  for (let z = RING_GAP / 2; z < PAGE_HEIGHT; z += RING_GAP) {
    ctx.beginPath();
    ctx.arc(0.25 * px, z * px, 0.07 * px, 0, Math.PI * 2);
    ctx.fill();
  }

  return ctx.canvas;
}

// A see-through layer of pencil marks.
export class Ink {
  private ctx = makeCanvas();
  readonly material: THREE.MeshLambertMaterial;
  private texture = new THREE.CanvasTexture(this.ctx.canvas);

  constructor(maxAnisotropy: number) {
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = maxAnisotropy;
    this.texture.generateMipmaps = false; // it changes often, so keep updates quick
    this.texture.minFilter = THREE.LinearFilter;
    this.material = new THREE.MeshLambertMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
    });
  }

  // One grain of graphite. A pencil line is thousands of these.
  mark(x: number, z: number, width: number, color: string) {
    const spread = width * PIXELS_PER_UNIT * 0.5;
    this.ctx.fillStyle = `rgba(${color},${0.2 + Math.random() * 0.35})`;
    this.ctx.beginPath();
    this.ctx.arc(
      this.toPixelX(x) + (Math.random() - 0.5) * spread * 1.5,
      this.toPixelY(z) + (Math.random() - 0.5) * spread * 1.5,
      spread * (0.2 + Math.random() * 0.28),
      0,
      Math.PI * 2,
    );
    this.ctx.fill();
    this.texture.needsUpdate = true;
  }

  rub(x: number, z: number, width: number) {
    this.ctx.globalCompositeOperation = "destination-out";
    this.ctx.fillStyle = "rgba(0,0,0,0.8)";
    this.ctx.beginPath();
    this.ctx.arc(this.toPixelX(x), this.toPixelY(z), (width / 2) * PIXELS_PER_UNIT, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.globalCompositeOperation = "source-over";
    this.texture.needsUpdate = true;
  }

  clear() {
    this.ctx.clearRect(0, 0, W, H);
    this.texture.needsUpdate = true;
  }

  private toPixelX(x: number) {
    return (x + PAGE_WIDTH / 2) * PIXELS_PER_UNIT;
  }
  private toPixelY(z: number) {
    return (z + PAGE_HEIGHT / 2) * PIXELS_PER_UNIT;
  }
}

export class Paper {
  readonly group = new THREE.Group();
  readonly ink: Ink; // the pitch and the players
  readonly shots: Ink; // the lines from flicks, wiped after each goal
  private geometry = new THREE.PlaneGeometry(PAGE_WIDTH, PAGE_HEIGHT, 50, 72);

  constructor(maxAnisotropy: number) {
    this.geometry.rotateX(-Math.PI / 2);

    const paperTexture = new THREE.CanvasTexture(paintPaper());
    paperTexture.colorSpace = THREE.SRGBColorSpace;
    paperTexture.anisotropy = maxAnisotropy;

    const sheet = new THREE.Mesh(
      this.geometry,
      new THREE.MeshLambertMaterial({ map: paperTexture, side: THREE.DoubleSide }),
    );
    sheet.castShadow = true;
    sheet.receiveShadow = true;

    this.ink = new Ink(maxAnisotropy);
    const marks = new THREE.Mesh(this.geometry, this.ink.material);
    marks.position.y = 0.004;
    marks.receiveShadow = true;
    this.shots = new Ink(maxAnisotropy);
    const shotMarks = new THREE.Mesh(this.geometry, this.shots.material);
    shotMarks.position.y = 0.005;
    shotMarks.receiveShadow = true;

    this.group.add(sheet, marks, shotMarks);
    this.curl(0);
  }

  // Lift the loose corners. 0 is flat, 1 is a well-used notebook.
  curl(amount: number) {
    const position = this.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) / (PAGE_WIDTH / 2);
      const z = position.getZ(i) / (PAGE_HEIGHT / 2);
      const bottomRight = Math.max(0, x + z - 1.6);
      const topRight = Math.max(0, x - z - 1.75);
      position.setY(i, amount * (bottomRight ** 2 * 3 + topRight ** 2 * 2));
    }
    position.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}
