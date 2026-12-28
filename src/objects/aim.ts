import * as THREE from "three";
import type { Team } from "../rules";
import { TEAM_COLORS } from "./guide";

// Shows who has possession (a pulsing ring) and which way they are about to flick (a few dots).

const GUIDE_LENGTH = 1.1; // how far ahead the dots reach. Shorter makes the game harder.
const DOTS = 6;

type Point = { x: number; z: number };

export class Aim {
  readonly group = new THREE.Group();
  private material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 });
  private ring = new THREE.Mesh(new THREE.RingGeometry(0.31, 0.38, 48), this.material);
  private dots = new THREE.Group();
  private time = 0;

  constructor() {
    this.ring.rotation.x = -Math.PI / 2;
    for (let i = 0; i < DOTS; i++) {
      const size = 0.055 - i * 0.005; // they fade out by getting smaller
      const dot = new THREE.Mesh(new THREE.CircleGeometry(size, 20), this.material);
      dot.rotation.x = -Math.PI / 2;
      this.dots.add(dot);
    }
    this.group.add(this.ring, this.dots);
    this.hide();
  }

  possession({ x, z }: Point, team: Team) {
    this.group.visible = true;
    this.group.position.x = x;
    this.group.position.z = z;
    this.material.color.set(TEAM_COLORS[team]);
    this.point(null);
  }

  // Which way the flick will go, or null when nobody is pulling.
  point(direction: Point | null) {
    this.dots.visible = direction !== null;
    if (!direction) return;
    this.dots.children.forEach((dot, i) => {
      const distance = 0.55 + (i / (DOTS - 1)) * (GUIDE_LENGTH - 0.55);
      dot.position.set(direction.x * distance, 0, direction.z * distance);
    });
  }

  // Slide the ring along the ruler to show where the ball went.
  travel({ x, z }: Point) {
    this.group.visible = true;
    this.group.position.x = x;
    this.group.position.z = z;
    this.point(null);
  }

  hide() {
    this.group.visible = false;
  }

  update(dt: number) {
    this.time += dt;
    this.ring.scale.setScalar(1 + Math.sin(this.time * 5) * 0.09);
  }
}
