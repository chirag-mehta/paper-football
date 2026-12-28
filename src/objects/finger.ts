import * as THREE from "three";

// One index finger, pressing on the rubber end of a pencil.

const SKIN = "#c98d66";
const NAIL = "#efc3ab";
const PRESSED_NAIL = "#fff3ea"; // nails go pale when you press hard
const ARRIVE_SECONDS = 0.3;
const PUNCH_SECONDS = 0.07; // how long it keeps going down after the pencil gives way

// The finger's bones, seen from the side: x runs back towards the hand, y is up.
// (0, 0) is where the pad touches the rubber.
const BONES = [
  { x: -0.1, y: 0.25, radius: 0.23 },
  { x: 0.2, y: 0.3, radius: 0.26 },
  { x: 0.75, y: 0.62, radius: 0.28 },
  { x: 1.4, y: 0.95, radius: 0.3 },
  { x: 2.3, y: 1.12, radius: 0.35 },
  { x: 3.1, y: 1.05, radius: 0.42 },
];

export class Finger {
  readonly model = new THREE.Group();
  private nail = new THREE.MeshLambertMaterial({ color: NAIL });
  private spot = new THREE.Vector3(); // the top of the pencil
  private hand = new THREE.Vector3(1, 0, 0); // which way the hand is
  private pressure = 0;
  private here = 0; // 0 = away, 1 = on the pencil
  private wanted = false;
  private punch = 0; // time since the pencil gave way

  constructor(sleeveColor: string) {
    const skin = new THREE.MeshLambertMaterial({ color: SKIN });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      this.model.add(mesh);
      return mesh;
    };

    add(fingerShape(), skin);
    const nail = add(new THREE.SphereGeometry(1, 24, 16), this.nail);
    nail.scale.set(0.17, 0.05, 0.15);
    nail.position.set(0.1, 0.515, 0);
    nail.rotation.z = 0.3;
    nail.castShadow = false;

    // The rest of the hand is curled up out of the way, going into a sleeve.
    const fist = add(new THREE.SphereGeometry(1, 32, 24), skin);
    fist.scale.set(0.85, 0.68, 0.75);
    fist.position.set(3.6, 0.8, -0.25);
    const sleeve = add(new THREE.CylinderGeometry(0.72, 0.9, 2.6, 32), new THREE.MeshLambertMaterial({ color: sleeveColor }));
    sleeve.rotation.z = -Math.PI / 2 + 0.25;
    sleeve.position.set(5.4, 0.45, -0.25);
    this.model.visible = false;
  }

  // Rest on top of the pencil. pressure goes from 0 to 1.
  press(spot: THREE.Vector3, hand: THREE.Vector3, pressure: number) {
    this.spot.copy(spot);
    this.hand.copy(hand);
    this.pressure = pressure;
    this.wanted = true;
    this.punch = 0;
  }

  // The pencil has gone: the finger drops, then pulls away.
  letGo() {
    this.wanted = false;
  }

  update(dt: number) {
    if (this.wanted) this.here = Math.min(this.here + dt / ARRIVE_SECONDS, 1);
    else {
      this.punch += dt;
      if (this.punch > PUNCH_SECONDS * 2) this.here = Math.max(this.here - dt / ARRIVE_SECONDS, 0);
      this.pressure = Math.max(this.pressure - dt / 0.2, 0);
    }
    this.model.visible = this.here > 0;
    if (!this.model.visible) return;

    const away = (1 - this.here) ** 2;
    const drop = 0.5 * Math.min(this.punch / PUNCH_SECONDS, 1);
    this.model.position
      .copy(this.spot)
      .addScaledVector(this.hand, away * 5)
      .add(new THREE.Vector3(0, away * 2.5 - drop - this.pressure * 0.07, 0));
    this.model.rotation.set(0, Math.atan2(-this.hand.z, this.hand.x), 0);
    this.model.rotateZ(this.pressure * 0.13); // the hand rises to put its weight on the tip
    this.nail.color.set(NAIL).lerp(new THREE.Color(PRESSED_NAIL), this.pressure);
  }
}

// A smooth tube through the bones, getting thicker towards the hand.
function fingerShape() {
  const curve = new THREE.CatmullRomCurve3(BONES.map(({ x, y }) => new THREE.Vector3(x, y, 0)));
  const rings = 48;
  const sides = 24;
  const shape = new THREE.TubeGeometry(curve, rings, 1, sides);
  const position = shape.attributes.position;
  const point = new THREE.Vector3();
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    const centre = curve.getPointAt(t);
    const bone = curve.getUtoTmapping(t, 0) * (BONES.length - 1);
    const i = Math.min(Math.floor(bone), BONES.length - 2);
    const radius = THREE.MathUtils.lerp(BONES[i].radius, BONES[i + 1].radius, bone - i);
    const round = Math.sqrt(Math.max(1 - (1 - Math.min(t / 0.07, 1)) ** 2, 0)); // a rounded fingertip
    for (let side = 0; side <= sides; side++) {
      const index = ring * (sides + 1) + side;
      point.fromBufferAttribute(position, index).sub(centre).multiplyScalar(radius * round).add(centre);
      position.setXYZ(index, point.x, point.y, point.z);
    }
  }
  shape.computeVertexNormals();
  return shape;
}
