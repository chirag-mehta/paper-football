import * as THREE from "three";
import { Ink, PAGE_HEIGHT, PAGE_WIDTH, RING_GAP, makeCanvas } from "./paper";

// The notebook. Its cover is the menu, and the pitch is the first page inside.

const THICKNESS = 0.34;
export const PAGE_Y = THICKNESS + 0.01;
export const COVER_Y = THICKNESS + 0.1;
export const COVER_SCALE = PAGE_HEIGHT / 12; // the label, title and doodles grow with the notebook

function paintCover() {
  const ctx = makeCanvas();
  const { width, height } = ctx.canvas;
  const px = (width / PAGE_WIDTH) * COVER_SCALE;

  // Brown cardboard with flecks in it
  ctx.fillStyle = "#cfa673";
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 30000; i++) {
    ctx.fillStyle = Math.random() < 0.55 ? "rgba(110,70,30,0.09)" : "rgba(255,235,200,0.12)";
    ctx.fillRect(Math.random() * width, Math.random() * height, 1 + Math.random() * 7, 1 + Math.random());
  }

  // The name label, like the ones on school books
  ctx.translate(width / 2, height / 2);
  ctx.fillStyle = "#fbf5e6";
  ctx.beginPath();
  ctx.roundRect(-2.7 * px, -0.95 * px, 5.4 * px, 3.75 * px, 0.16 * px);
  ctx.fill();
  ctx.strokeStyle = "#c4452f";
  ctx.lineWidth = 0.05 * px;
  ctx.beginPath();
  ctx.roundRect(-2.55 * px, -0.8 * px, 5.1 * px, 3.45 * px, 0.1 * px);
  ctx.stroke();
  return ctx.canvas;
}

export class Notebook {
  readonly group = new THREE.Group();
  readonly ink: Ink;
  private cover = new THREE.Group();

  constructor(maxAnisotropy: number) {
    const pages = new THREE.Mesh(
      new THREE.BoxGeometry(PAGE_WIDTH, THICKNESS, PAGE_HEIGHT),
      new THREE.MeshLambertMaterial({ color: "#efe8d6" }),
    );
    pages.position.y = THICKNESS / 2;

    const texture = new THREE.CanvasTexture(paintCover());
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;
    const card = new THREE.MeshLambertMaterial({ color: "#b98d5b" });
    const front = new THREE.MeshLambertMaterial({ map: texture });
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(PAGE_WIDTH, 0.05, PAGE_HEIGHT + 0.1),
      [card, card, front, card, card, card],
    );
    board.position.set(PAGE_WIDTH / 2, 0.03, 0);

    this.ink = new Ink(maxAnisotropy);
    const marks = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_WIDTH, PAGE_HEIGHT), this.ink.material);
    marks.rotation.x = -Math.PI / 2;
    marks.position.set(PAGE_WIDTH / 2, 0.06, 0);

    // The cover turns around the binding along the left edge.
    this.cover.position.set(-PAGE_WIDTH / 2, THICKNESS + 0.03, 0);
    this.cover.add(board, marks);

    const ringCount = Math.floor(PAGE_HEIGHT / RING_GAP);
    const rings = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.27, 0.035, 10, 28),
      new THREE.MeshStandardMaterial({ color: "#4a4d52", metalness: 0.4, roughness: 0.4 }),
      ringCount,
    );
    for (let i = 0; i < ringCount; i++) {
      const z = -PAGE_HEIGHT / 2 + RING_GAP * (i + 0.5);
      rings.setMatrixAt(i, new THREE.Matrix4().makeTranslation(-PAGE_WIDTH / 2, THICKNESS / 2 + 0.05, z));
    }

    for (const mesh of [pages, board, rings]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    marks.receiveShadow = true;
    this.group.add(pages, this.cover, rings);
  }

  // Put something on the front, so that it turns with the cover.
  putOnCover(object: THREE.Object3D) {
    this.cover.attach(object);
  }

  // Stick something flat inside the cover, so you see it once the notebook is open.
  // x is the distance from the binding.
  stickInside(object: THREE.Object3D, x: number, z: number) {
    object.rotation.set(Math.PI / 2, 0, Math.PI + 0.04); // face down, slightly crooked
    object.position.set(x, -0.004, z);
    this.cover.add(object);
  }

  // 0 = closed, 1 = opened out flat, with its far edge touching the desk
  open(amount: number) {
    this.cover.rotation.z = (Math.PI + 0.04) * amount;
  }
}
