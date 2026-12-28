import * as THREE from "three";
import type { Team } from "../rules";
import { TEAM_COLORS } from "./guide";

// A pulsing ring around whoever has the ball. It also shows where the ball travels.

type Point = { x: number; z: number };

export class Aim {
  readonly group = new THREE.Group();
  private material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 });
  private ring = new THREE.Mesh(new THREE.RingGeometry(0.31, 0.38, 48), this.material);
  private time = 0;

  constructor() {
    this.ring.rotation.x = -Math.PI / 2;
    this.group.add(this.ring);
    this.hide();
  }

  possession({ x, z }: Point, team: Team) {
    this.group.visible = true;
    this.group.position.x = x;
    this.group.position.z = z;
    this.material.color.set(TEAM_COLORS[team]);
  }

  // Slide the ring along the ruler to show where the ball went.
  travel({ x, z }: Point) {
    this.group.visible = true;
    this.group.position.x = x;
    this.group.position.z = z;
  }

  hide() {
    this.group.visible = false;
  }

  update(dt: number) {
    this.time += dt;
    this.ring.scale.setScalar(1 + Math.sin(this.time * 5) * 0.09);
  }
}
