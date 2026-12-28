import * as THREE from "three";
import type { Point, Team } from "../rules";
import { TEAM_COLORS } from "./guide";
import { PAGE_HEIGHT, PAGE_WIDTH } from "./paper";

// Short-lived things: torn paper thrown in the air after a goal, and the snap of a kick.

const SCRAPS = 240;
const SCRAP_SECONDS = 3.1; // all gone before the next turn starts
const GRAVITY = 5;
const LINES = 7; // in the snap
const SNAP_SECONDS = 0.28;
const GRAINS = 26; // of graphite, when a pencil slips
const DUST_SECONDS = 0.55;

type Scrap = { at: THREE.Vector3; speed: THREE.Vector3; spin: THREE.Vector3; turn: THREE.Euler; size: number };

export class Sparks {
  readonly group = new THREE.Group();
  still = false; // for people who prefer less motion
  private paper = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.17, 0.12),
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
    SCRAPS,
  );
  private scraps: Scrap[] = [];
  private fallen = 100; // seconds since they were thrown
  private snapping = 100; // seconds since the kick
  private lines = new THREE.Group();
  private ink = new THREE.MeshBasicMaterial({ transparent: true });

  private dust = new THREE.InstancedMesh(
    new THREE.CircleGeometry(0.035, 6).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: "#3a383f", transparent: true, depthWrite: false }),
    GRAINS,
  );
  private grains: { at: THREE.Vector3; speed: THREE.Vector3; size: number }[] = [];
  private dusty = 100;

  constructor(private floor: number) {
    this.dust.frustumCulled = false;
    this.dust.visible = false;
    this.group.add(this.dust);
    this.paper.castShadow = true;
    this.paper.frustumCulled = false;
    this.paper.visible = false;
    for (let i = 0; i < LINES; i++) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.05), this.ink);
      line.rotation.set(-Math.PI / 2, 0, (i / LINES) * Math.PI * 2);
      this.lines.add(line);
    }
    this.lines.visible = false;
    this.group.add(this.paper, this.lines);
  }

  // Throw scraps from behind a goal, towards the middle. end: negative for the top, positive for the bottom.
  throwPaper(end: number, team: Team) {
    if (this.still) return;
    const colors = [TEAM_COLORS[team], TEAM_COLORS[team], "#fffaf0", "#ffd84d"].map((c) => new THREE.Color(c));
    const spread = (size: number) => (Math.random() - 0.5) * size;
    this.scraps = Array.from({ length: SCRAPS }, (_, i) => {
      this.paper.setColorAt(i, colors[i % colors.length]);
      return {
        at: new THREE.Vector3(spread(PAGE_WIDTH), 0.8 + Math.random(), Math.sign(end) * (PAGE_HEIGHT / 2 + 0.4) + spread(1)),
        speed: new THREE.Vector3(spread(4), 3.5 + Math.random() * 3.5, -Math.sign(end) * (1 + Math.random() * 6)),
        spin: new THREE.Vector3(spread(14), spread(14), spread(14)),
        turn: new THREE.Euler(spread(6), spread(6), spread(6)),
        size: 0.7 + Math.random() * 0.8,
      };
    });
    this.paper.instanceColor!.needsUpdate = true;
    this.fallen = 0;
  }

  // A clean page for the next turn.
  clearPaper() {
    this.fallen = 100;
  }

  // A few comic-book lines flying out from where the ball was hit.
  snap({ x, z }: Point, team: Team) {
    if (this.still) return;
    this.lines.position.set(x, this.floor + 0.04, z);
    this.ink.color.set(TEAM_COLORS[team]);
    this.snapping = 0;
  }

  // Graphite sprays forward from the tip. power: from 0 to 1.
  puff({ x, z }: Point, direction: Point, power: number) {
    if (this.still) return;
    this.dusty = 0;
    this.grains = Array.from({ length: GRAINS }, () => {
      const angle = Math.atan2(direction.z, direction.x) + (Math.random() - 0.5) * 1.5;
      const speed = (1 + Math.random() * 4) * (0.6 + power * 0.6);
      return {
        at: new THREE.Vector3(x, this.floor + 0.05, z),
        speed: new THREE.Vector3(Math.cos(angle) * speed, 0.6 + Math.random() * 2.2, Math.sin(angle) * speed),
        size: 0.4 + Math.random() * 0.9,
      };
    });
  }

  private updateDust(dt: number) {
    this.dusty += dt;
    this.dust.visible = this.dusty < DUST_SECONDS;
    if (!this.dust.visible) return;
    const left = 1 - this.dusty / DUST_SECONDS;
    this.dust.material.opacity = left * 0.8;
    const matrix = new THREE.Matrix4();
    this.grains.forEach(({ at, speed, size }, i) => {
      speed.y -= 9 * dt;
      speed.x *= 1 - 3 * dt;
      speed.z *= 1 - 3 * dt;
      at.addScaledVector(speed, dt);
      at.y = Math.max(at.y, this.floor + 0.02);
      this.dust.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(at));
    });
    this.dust.instanceMatrix.needsUpdate = true;
  }

  update(dt: number) {
    this.updateDust(dt);
    this.snapping += dt;
    const t = this.snapping / SNAP_SECONDS;
    this.lines.visible = t < 1;
    if (t < 1) {
      const out = 1 - (1 - t) ** 3;
      this.ink.opacity = 1 - t ** 2;
      this.lines.children.forEach((line, i) => {
        const angle = line.rotation.z;
        const distance = 0.25 + out * (i % 2 ? 0.55 : 0.8);
        line.position.set(Math.cos(angle) * distance, 0, -Math.sin(angle) * distance);
        line.scale.set(0.38 * (1 - out) + 0.05, 1 - t * 0.6, 1);
      });
    }

    this.fallen += dt;
    this.paper.visible = this.fallen < SCRAP_SECONDS;
    if (!this.paper.visible) return;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const leaving = THREE.MathUtils.clamp((SCRAP_SECONDS - this.fallen) / 0.7, 0, 1); // shrink away at the end
    this.scraps.forEach((scrap, i) => {
      const { at, speed, spin, turn: angle, size } = scrap;
      const onPage = Math.abs(at.x) < PAGE_WIDTH / 2 && Math.abs(at.z) < PAGE_HEIGHT / 2;
      const ground = (onPage ? this.floor : 0) + 0.02;
      if (at.y > ground) {
        speed.y = Math.max(speed.y - GRAVITY * dt, -1.3 - size * 0.5); // paper falls slowly
        speed.x *= 1 - 0.9 * dt;
        speed.z *= 1 - 0.9 * dt;
        at.addScaledVector(speed, dt);
        at.x += Math.sin(this.fallen * 5 + i) * 0.5 * dt; // and flutters
        angle.set(angle.x + spin.x * dt, angle.y + spin.y * dt, angle.z + spin.z * dt);
        if (at.y <= ground) {
          at.y = ground;
          angle.set(-Math.PI / 2, 0, angle.z);
        }
      }
      matrix.compose(at, turn.setFromEuler(angle), new THREE.Vector3().setScalar(size * leaving));
      this.paper.setMatrixAt(i, matrix);
    });
    this.paper.instanceMatrix.needsUpdate = true;
  }
}
