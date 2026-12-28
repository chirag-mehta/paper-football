import * as THREE from "three";
import {
  BOX_DEPTH, BOX_WIDTH, CENTRE_RADIUS, KEEPERS, MIN_DISTANCE, PITCH_HEIGHT, PLAYER_RADIUS,
  type Player, type Team,
} from "../rules";
import { PAGE_HEIGHT, PAGE_WIDTH, makeCanvas } from "./paper";

// Help printed on the page: which keeper is whose, and where players can't go.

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
  private spacing = new THREE.Group();
  // The preview under the mouse: a circle for team 1, a cross for team 2
  private ghost = new THREE.Group();
  private ghostMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8 });
  private ghostShapes: Record<Team, THREE.Object3D>;

  constructor(sharpness: number) {
    this.names = new Overlay(0.002, sharpness);
    this.blocked = new Overlay(0.006, sharpness);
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
    this.group.add(this.names.mesh, this.blocked.mesh, this.spacing, this.ghost);
    this.paintBlocked();
  }

  // Write each player's name in front of their keeper.
  show(names: Record<Team, string>) {
    for (const keeper of KEEPERS) {
      const name = names[keeper.team];
      const z = keeper.z - Math.sign(keeper.z) * 0.6;
      let width = 0;
      this.names.paint((ctx) => {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = TEAM_COLORS[keeper.team];
        ctx.font = '0.5px "Patrick Hand"';
        width = ctx.measureText(name).width;
        const size = Math.min(0.5, (0.5 * (BOX_WIDTH - 0.4)) / width); // shrink long names to fit
        width *= size / 0.5;
        ctx.font = `${size}px "Patrick Hand"`;
        ctx.fillText(name, keeper.x, z);
      });
      // Leave a gap in the shading so the name is easy to read.
      this.blocked.paint((ctx) => ctx.clearRect(-width / 2 - 0.1, z - 0.27, width + 0.2, 0.54));
    }
    this.names.target = 1;
    this.blocked.target = 1;
  }

  // Players must also keep a little distance from each other.
  addSpacing({ x, z }: Player) {
    const reach = MIN_DISTANCE - PLAYER_RADIUS;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(reach, 48),
      new THREE.MeshBasicMaterial({ color: "#4a4650", transparent: true, opacity: 0.08, depthWrite: false }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, 0.008, z);
    this.spacing.add(disc);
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
    this.spacing.visible = false;
    this.preview(null);
  }

  update(dt: number) {
    this.names.update(dt);
    this.blocked.update(dt);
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
      ctx.strokeStyle = "rgba(60,56,66,0.3)";
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      for (let x = -PAGE_WIDTH * 2; x < PAGE_WIDTH * 2; x += 0.17) {
        ctx.moveTo(x, -PAGE_HEIGHT / 2);
        ctx.lineTo(x + PAGE_HEIGHT, PAGE_HEIGHT / 2);
      }
      ctx.stroke();
    });
  }
}
