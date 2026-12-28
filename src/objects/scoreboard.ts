import * as THREE from "three";
import { GOALS_TO_WIN, type Team } from "../rules";
import { TEAM_COLORS } from "./guide";

// A paper note, stuck inside the cover, where the score is kept.

const WIDTH = 2.9;
const HEIGHT = 2.5;
const PIXELS_PER_UNIT = 200;

export class Scoreboard {
  readonly mesh: THREE.Mesh;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private material: THREE.MeshLambertMaterial;

  constructor(sharpness: number) {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH * PIXELS_PER_UNIT;
    canvas.height = HEIGHT * PIXELS_PER_UNIT;
    this.ctx = canvas.getContext("2d")!;
    this.ctx.scale(PIXELS_PER_UNIT, PIXELS_PER_UNIT); // paint in page units
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = sharpness;
    this.material = new THREE.MeshLambertMaterial({ map: this.texture, transparent: true });
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(WIDTH, HEIGHT),
      this.material,
    );
    this.mesh.receiveShadow = true;
  }

  // Fade away while the score is shown on screen instead.
  fade(visible: boolean, dt: number) {
    const { material } = this;
    material.opacity = THREE.MathUtils.clamp(material.opacity + (visible ? dt : -dt) / 0.25, 0, 1);
    this.mesh.visible = material.opacity > 0;
  }

  show(names: Record<Team, string>, score: Record<Team, number>) {
    const { ctx } = this;
    ctx.fillStyle = "#fbf5e6";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textBaseline = "alphabetic";

    ctx.fillStyle = "#3a383f";
    ctx.textAlign = "center";
    ctx.font = '0.42px "Patrick Hand"';
    ctx.fillText(`First to ${GOALS_TO_WIN}`, WIDTH / 2, 0.52);

    ctx.strokeStyle = "rgba(84,132,190,0.5)";
    ctx.lineWidth = 0.015;
    for (const y of [0.7, 1.45, 2.2]) {
      ctx.beginPath();
      ctx.moveTo(0.2, y);
      ctx.lineTo(WIDTH - 0.2, y);
      ctx.stroke();
    }

    for (const team of [1, 2] as Team[]) {
      const y = team === 1 ? 1.31 : 2.06;
      const room = WIDTH - 1.15;
      ctx.fillStyle = TEAM_COLORS[team];
      ctx.textAlign = "left";
      ctx.font = '0.46px "Patrick Hand"';
      const size = Math.min(0.46, (0.46 * room) / ctx.measureText(names[team]).width); // shrink long names
      ctx.font = `${size}px "Patrick Hand"`;
      ctx.fillText(names[team], 0.25, y);
      ctx.textAlign = "right";
      ctx.font = '0.66px "Patrick Hand"';
      ctx.fillText(String(score[team]), WIDTH - 0.3, y);
    }
    this.texture.needsUpdate = true;
  }
}
