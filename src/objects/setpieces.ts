import * as THREE from "three";
import { GOAL_WIDTH, type Ball, type Team, attackingEnd } from "../rules";
import { TEAM_COLORS, outline } from "./guide";

// What makes some kicks special: a flag at a corner, somebody to take the throw, and a
// highlighter over the goal when there is a real chance to score.

const FLAG = { height: 1.5, width: 0.8, drop: 0.55, aside: 0.55 }; // aside: how far behind the goal line it stands
const THROWER = 0.62; // how far behind the ball they stand
const HIGHLIGHTER = { color: "#ffd21f", opacity: 0.5, seconds: 0.38 };

export class SetPieces {
  readonly group = new THREE.Group();
  still = false; // for people who prefer less motion
  private time = 0;
  private flag = new THREE.Group();
  private cloth: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private flagUp = 0;
  private corner = false;
  private throwers: Record<Team, { group: THREE.Group; ink: THREE.MeshBasicMaterial }>;
  private throwing: Team | null = null;
  private thrown = 0; // seconds since the ball left their hands
  private home = { x: 0, z: 0, side: 1 };
  private glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private glowing = false;
  private swiped = 0;

  constructor() {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, FLAG.height, 10).translate(0, FLAG.height / 2, 0),
      new THREE.MeshStandardMaterial({ color: "#fbf5e6", roughness: 0.5 }),
    );
    // A paper triangle, wide at the pole and pointed at the other end.
    const shape = new THREE.PlaneGeometry(FLAG.width, FLAG.drop, 12, 1).translate(FLAG.width / 2, 0, 0);
    const { position } = shape.attributes;
    for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) * (1 - position.getX(i) / FLAG.width));
    this.cloth = new THREE.Mesh(shape, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
    this.cloth.position.y = FLAG.height - FLAG.drop / 2;
    pole.castShadow = this.cloth.castShadow = true;
    this.flag.add(pole, this.cloth);

    // Drawn like the keepers: a player's mark with two stick arms, reaching for the ball.
    const thrower = (team: Team) => {
      const ink = new THREE.MeshBasicMaterial({ color: TEAM_COLORS[team], transparent: true, opacity: 0 });
      const group = new THREE.Group();
      group.add(outline(team, ink));
      const limb = (x1: number, z1: number, x2: number, z2: number) => {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(Math.hypot(x2 - x1, z2 - z1) + 0.04, 0.05), ink);
        line.rotation.set(-Math.PI / 2, 0, Math.atan2(-(z2 - z1), x2 - x1));
        line.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
        group.add(line);
      };
      for (const side of [-1, 1]) {
        limb(0.12, side * 0.17, 0.42, side * 0.33);
        limb(0.42, side * 0.33, THROWER + 0.04, side * 0.27);
        limb(THROWER + 0.04, side * 0.27, THROWER + 0.13, side * 0.33);
        limb(THROWER + 0.04, side * 0.27, THROWER + 0.17, side * 0.23);
      }
      return { group, ink };
    };
    this.throwers = { 1: thrower(1), 2: thrower(2) };

    this.glow = new THREE.Mesh(
      swipe(GOAL_WIDTH + 0.5, 0.86),
      new THREE.MeshBasicMaterial({
        color: HIGHLIGHTER.color, transparent: true, opacity: HIGHLIGHTER.opacity, depthWrite: false,
        blending: THREE.MultiplyBlending, premultipliedAlpha: true,
      }),
    );
    this.glow.visible = false;
    this.group.add(this.flag, this.glow, this.throwers[1].group, this.throwers[2].group);
  }

  // Get ready for this turn. chance: could they really score from here?
  prepare({ team, restart, x, z }: Ball, chance: boolean) {
    this.corner = restart === "corner";
    if (this.corner) {
      this.flagUp = 0;
      this.flag.position.set(x, 0, z + Math.sign(z) * FLAG.aside);
      this.flag.rotation.y = (-Math.sign(z) * Math.PI) / 2; // flying away from the pitch, side on to the kicker
      this.cloth.material.color.set(TEAM_COLORS[team]);
    }
    this.throwing = restart === "throw-in" ? team : null;
    this.thrown = 0;
    this.home = { x, z, side: Math.sign(x) || 1 };
    for (const t of [1, 2] as Team[]) this.throwers[t].ink.opacity = 0;

    this.glowing = chance;
    this.swiped = 0;
    this.glow.position.set(0, 0.008, attackingEnd(team) + Math.sign(attackingEnd(team)) * 0.36);
  }

  // The ball is on its way.
  release() {
    this.corner = this.glowing = false;
    if (this.throwing) this.thrown = 0.001;
  }

  update(dt: number) {
    this.time += dt;
    this.flagUp = THREE.MathUtils.clamp(this.flagUp + (this.corner ? dt / 0.45 : -dt / 0.5), 0, 1);
    this.flag.visible = this.flagUp > 0;
    if (this.flag.visible) {
      const t = this.flagUp - 1;
      this.flag.scale.setScalar(Math.max(1 + 2.4 * t ** 3 + 1.4 * t ** 2, 0.001)); // springs up a little too far
      const { position } = this.cloth.geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const out = position.getX(i) / FLAG.width;
        position.setZ(i, this.still ? 0 : Math.sin(this.time * 9 - out * 5) * 0.09 * out);
      }
      position.needsUpdate = true;
      this.cloth.geometry.computeVertexNormals();
    }

    const { x, z, side } = this.home;
    for (const team of [1, 2] as Team[]) {
      const { group, ink } = this.throwers[team];
      const here = this.throwing === team;
      if (here && this.thrown) this.thrown += dt;
      const gone = THREE.MathUtils.clamp((this.thrown - 0.45) / 0.3, 0, 1);
      ink.opacity = THREE.MathUtils.damp(ink.opacity, here ? 1 - gone : 0, 14, dt);
      group.visible = ink.opacity > 0.01;
      // They lean back while they wait, then swing through with the ball.
      const swing = this.thrown ? Math.min(this.thrown / 0.12, 1) : 0;
      const wait = this.still ? 0 : Math.sin(this.time * 2.6) * 0.025;
      group.position.set(x + side * (THROWER + wait - swing * 0.2), 0.012, z);
      group.rotation.y = side > 0 ? Math.PI : 0;
    }

    this.swiped = THREE.MathUtils.clamp(this.swiped + (this.glowing ? dt : -dt * 1.6) / HIGHLIGHTER.seconds, 0, 1);
    this.glow.visible = this.swiped > 0;
    this.glow.scale.x = this.still ? 1 : 1 - (1 - this.swiped) ** 3 || 0.001;
    this.glow.material.opacity = HIGHLIGHTER.opacity * Math.min(this.swiped * 2, 1);
  }
}

// Two overlapping strokes of a highlighter, with untidy ends.
function swipe(width: number, height: number) {
  const shapes = [-1, 1].map((row) => {
    const shape = new THREE.Shape();
    const middle = (row * height) / 4;
    const half = height * 0.27;
    const left = -width / 2 + row * 0.07;
    const right = width / 2 + row * 0.05;
    shape.moveTo(left, middle - half);
    shape.lineTo(right - 0.05, middle - half + 0.03);
    shape.quadraticCurveTo(right + 0.05, middle, right, middle + half + 0.02);
    shape.lineTo(left + 0.06, middle + half - 0.02);
    shape.quadraticCurveTo(left - 0.05, middle, left, middle - half);
    return shape;
  });
  return new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2);
}

