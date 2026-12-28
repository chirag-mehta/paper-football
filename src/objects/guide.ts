import * as THREE from "three";
import {
  BOX_DEPTH, BOX_WIDTH, CENTRE_RADIUS, GOAL_WIDTH, PITCH_HEIGHT, PITCH_WIDTH, PLAYER_RADIUS,
  type Team,
} from "../rules";
import { PAGE_HEIGHT, PAGE_WIDTH, makeCanvas } from "./paper";

// Help printed on the page: which goal is whose, and where players can't go.

export const TEAM_COLORS: Record<Team, string> = { 1: "#2f66c4", 2: "#d2402f" };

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
  // The preview under the mouse: a circle for team 1, a cross for team 2
  private ghost = new THREE.Group();
  private ghostMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8 });
  private ghostShapes: Record<Team, THREE.Object3D>;

  constructor(sharpness: number) {
    this.names = new Overlay(0.002, sharpness);
    this.blocked = new Overlay(0.006, sharpness);
    this.farHalf = new Overlay(0.006, sharpness);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(PLAYER_RADIUS - 0.03, PLAYER_RADIUS + 0.03, 40),
      this.ghostMaterial,
    );
    const cross = new THREE.Group();
    for (const angle of [Math.PI / 4, -Math.PI / 4]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.06), this.ghostMaterial);
      line.rotation.z = angle;
      cross.add(line);
    }
    this.ghostShapes = { 1: ring, 2: cross };
    this.ghost.add(ring, cross);
    this.ghost.rotation.x = -Math.PI / 2;
    this.ghost.position.y = 0.02;
    this.ghost.visible = false;
    this.group.add(this.names.mesh, this.blocked.mesh, this.farHalf.mesh, this.ghost);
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
    this.ghost.visible = spot !== null;
    if (!spot) return;
    this.ghost.position.x = spot.x;
    this.ghost.position.z = spot.z;
    this.ghostShapes[1].visible = spot.team === 1;
    this.ghostShapes[2].visible = spot.team === 2;
    this.ghostMaterial.color.set(spot.allowed ? TEAM_COLORS[spot.team] : "#8a858c");
  }

  finishPlacing() {
    this.blocked.target = 0;
    this.preview(null);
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

  update(dt: number) {
    this.time += dt;
    this.names.update(dt);
    this.blocked.update(dt);
    this.farHalf.update(dt);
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
