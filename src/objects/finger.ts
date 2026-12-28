import * as THREE from "three";

const SKIN = "#c98d66";
const NAIL = "#efc3ab";
const PRESSED_NAIL = new THREE.Color("#fff3ea");
const CREASE = "#a46646";
const CREAM = "#fff6de";

const ARRIVE_SECONDS = 0.3;
const PUNCH_SECONDS = 0.07;
const RELAX_SECONDS = 0.2;
const REACH = 5;
const LIFT = 2.5;
const DROP = 0.5;
const PRESS_TILT = 0.13;
const PAD_GIVE = 0.035;
const HAND_SCALE = 0.90; // scale about the spot on the rubber

// Read each table along the part, one cross section per row.
// The first three numbers place its centre. The next two size it up and across.
// The last number tilts the slice in degrees as a finger bends.
type Slice = [x: number, y: number, z: number, halfHeight: number, halfWidth: number, angle?: number];
const SIDES = 24;
const WRIST_ROLL = -0.69; // twist around the index to show the fingers tucked underneath
const KNUCKLE_Y = 0.90;
const TURN = 0.24; // swing the wrist towards screen right, away from the camera
const JOINTS = [6, 9]; // slices with a crease
const FOLD_WIDTH = 0.008;
const CORNER_POWER = 0.78; // 1 gives an oval, lower values give squarer corners
const RIBS = 24;
const RIB_DEPTH = 0.009;
const WRIST_AXIS = new THREE.Vector3(1, 0, 0);
const ROLL_START = 0.85;
const ROLL_END = 1.58;
const STEPS_PER_SLICE = 3;
const INDEX_NAIL = { x: 0.088, y: 0.416, z: 0.066, roll: 0.38, tilt: 0.34 };
const THUMB_NAIL = { x: 1.35, y: 0.47, z: 0.568, roll: 1.24, tilt: 0.16 };
const THUMB_BASE = new THREE.Vector3(0.10, -0.08, -0.04);
const THUMB_BLEND = 0.28; // distance over which the thumb takes on the palm's shading

// From the pad at (0, 0, 0), over the index and back of the hand to the wrist.
function handSlices(press: number): Slice[] {
  const firstBend = 0.36 - press * 0.04;
  const knuckle = 0.81 - press * 0.09;
  return [
    [-0.17, 0.19, 0, 0, 0],
    [-0.15, 0.19, 0, 0.09, 0.12],
    [-0.09, 0.20, 0, 0.17, 0.19],
    [0, 0.205, 0, 0.205, 0.22],
    [0.14, 0.236, 0, 0.22, 0.23, 12],
    [0.30, firstBend - 0.045, 0, 0.20, 0.22, 26],
    [0.39, firstBend, 0, 0.215, 0.225, 40],
    [0.48, firstBend + 0.10, 0, 0.20, 0.21, 48],
    [0.70, knuckle - 0.10, 0, 0.21, 0.22, 42],
    [0.82, knuckle, 0, 0.235, 0.24, 28],
    [0.95, knuckle + 0.05, 0, 0.23, 0.24, 12],
    [1.19, 0.91 - press * 0.045, 0, 0.23, 0.25, 8],
    [1.37, 0.92, -0.04, 0.265, 0.325],
    [1.51, 0.91, -0.26, 0.32, 0.56],
    [1.64, 0.87, -0.51, 0.38, 0.825],
    [1.85, 0.84, -0.55, 0.43, 0.89],
    [2.15, 0.80, -0.52, 0.45, 0.86],
    [2.46, 0.76, -0.48, 0.43, 0.76],
    [2.75, 0.72, -0.45, 0.40, 0.61],
    [3.18, 0.70, -0.45, 0.41, 0.58],
    [3.30, 0.70, -0.45, 0, 0],
  ];
}

// The thumb widens past the nail and sinks into the palm.
const THUMB: Slice[] = [
  [1.09, 0.36, 0.36, 0, 0],
  [1.12, 0.36, 0.36, 0.13, 0.12],
  [1.20, 0.37, 0.37, 0.21, 0.19],
  [1.34, 0.39, 0.38, 0.24, 0.22, 8],
  [1.56, 0.43, 0.38, 0.22, 0.21, 15],
  [1.70, 0.49, 0.36, 0.25, 0.23, 25],
  [1.93, 0.61, 0.26, 0.29, 0.27, 21],
  [2.18, 0.70, 0.11, 0.32, 0.28, 9],
  [2.46, 0.76, -0.08, 0.28, 0.25],
  [2.70, 0.72, -0.23, 0, 0],
];

// From the hidden fingertip, around the curl and up to the knuckle.
const CURL: Slice[] = [
  [1.85, 0.52, 0, 0, 0, 265],
  [1.84, 0.40, 0, 0.18, 0.19, 257],
  [1.78, 0.22, 0, 0.205, 0.20, 222],
  [1.61, 0.10, 0, 0.21, 0.21, 185],
  [1.38, 0.14, 0, 0.20, 0.215, 159],
  [1.20, 0.28, 0, 0.215, 0.22, 124],
  [1.14, 0.42, 0, 0.235, 0.235, 90],
  [1.19, 0.58, 0, 0.225, 0.23, 64],
  [1.34, 0.83, 0, 0.23, 0.225, 48],
  [1.55, 0.96, 0, 0.29, 0.25, 14],
  [1.78, 0.96, 0, 0.28, 0.25],
  [2.04, 0.89, 0, 0, 0],
];
const FINGERS = [
  { x: 0, y: 0, z: -0.45, size: 1 },
  { x: 0.26, y: 0.01, z: -0.88, size: 0.94 },
  { x: 0.61, y: 0.06, z: -1.25, size: 0.80 },
];

const NAIL_SHAPE: Slice[] = [
  [-0.17, 0, 0, 0, 0],
  [-0.155, 0, 0, 0.025, 0.105],
  [-0.115, 0, 0, 0.037, 0.147],
  [0.055, 0, 0, 0.042, 0.15],
  [0.13, 0, 0, 0.033, 0.124],
  [0.165, 0, 0, 0.02, 0.075],
  [0.18, 0, 0, 0, 0],
];

const CUFF: Slice[] = [
  [2.77, 0.72, -0.45, 0, 0],
  [2.77, 0.72, -0.45, 0.46, 0.63],
  [2.80, 0.72, -0.45, 0.51, 0.68],
  [2.86, 0.72, -0.45, 0.54, 0.71],
  [3.32, 0.72, -0.45, 0.55, 0.72],
  [3.38, 0.72, -0.45, 0.52, 0.69],
  [3.40, 0.72, -0.45, 0, 0],
];
const STRIPES = [2.95, 3.14];
function stripeAt(x: number): Slice[] {
  return [
    [x, 0.72, -0.45, 0.535, 0.705],
    [x + 0.01, 0.72, -0.45, 0.553, 0.723],
    [x + 0.08, 0.72, -0.45, 0.555, 0.725],
    [x + 0.09, 0.72, -0.45, 0.535, 0.705],
  ];
}

const SLEEVE: Slice[] = [
  [3.26, 0.72, -0.45, 0, 0],
  [3.32, 0.72, -0.45, 0.54, 0.71],
  [3.42, 0.73, -0.45, 0.65, 0.80],
  [3.56, 0.74, -0.45, 0.69, 0.84],
  [3.92, 0.78, -0.45, 0.68, 0.83],
  [9, 1.36, -0.45, 0.91, 1.05],
  [9, 1.36, -0.45, 0, 0],
];

export class Finger {
  readonly model = new THREE.Group();
  private nail = new THREE.MeshLambertMaterial({ color: NAIL });
  private bends: THREE.Mesh[] = [];
  private spot = new THREE.Vector3();
  private hand = new THREE.Vector3(1, 0, 0);
  private pressure = 0;
  private here = 0;
  private wanted = false;
  private punch = 0;

  constructor(sleeveColor: string) {
    this.model.scale.setScalar(HAND_SCALE);
    const skin = new THREE.MeshLambertMaterial({ color: SKIN });
    const cloth = new THREE.MeshLambertMaterial({ color: sleeveColor });
    const stripe = new THREE.MeshLambertMaterial({ color: CREAM });
    const crease = new THREE.MeshLambertMaterial({ color: CREASE });

    // Build both poses once. Three blends them as the player presses.
    const relaxed = handSlices(0);
    const pressed = handSlices(1);
    const hand = flexible(sculpt(relaxed, "hand"), sculpt(pressed, "hand"), skin);
    this.bends.push(hand);
    for (const joint of JOINTS) {
      this.bends.push(flexible(fold(relaxed[joint]), fold(pressed[joint]), crease));
    }
    this.model.add(...this.bends);

    const nailShape = sculpt(NAIL_SHAPE);
    const makeNail = (pose: typeof INDEX_NAIL, material: THREE.Material) => {
      const nail = new THREE.Mesh(nailShape, material);
      nail.position.set(pose.x, pose.y, pose.z);
      nail.rotation.set(pose.roll, 0, pose.tilt, "ZXY");
      return nail;
    };
    this.model.add(makeNail(INDEX_NAIL, this.nail));

    // Roll the fist about the index knuckle, leaving the pad flat.
    const fist = new THREE.Group();
    this.model.add(fist);
    fist.rotation.x = WRIST_ROLL;
    fist.position.copy(rollPoint(new THREE.Vector3(), WRIST_ROLL));

    const curl = sculpt(CURL);
    for (const { x, y, z, size } of FINGERS) {
      const finger = new THREE.Mesh(curl, skin);
      finger.scale.setScalar(size);
      finger.position.set(x, y, z);
      fist.add(finger);
    }
    const thumb = new THREE.Mesh(sculpt(THUMB), skin);
    thumb.position.copy(THUMB_BASE);
    blendThumb(thumb.geometry, hand.geometry);
    thumb.add(makeNail(THUMB_NAIL, new THREE.MeshLambertMaterial({ color: NAIL })));
    fist.add(thumb);

    fist.add(new THREE.Mesh(sculpt(CUFF, "cuff"), cloth));
    for (const x of STRIPES) {
      fist.add(new THREE.Mesh(sculpt(stripeAt(x), "cuff"), stripe));
    }
    fist.add(new THREE.Mesh(sculpt(SLEEVE, "sleeve"), cloth));
    this.model.visible = false;
  }

  // left: use the left hand, which comes in from the other side.
  press(spot: THREE.Vector3, hand: THREE.Vector3, pressure: number, left = false) {
    this.model.scale.z = Math.abs(this.model.scale.z) * (left ? -1 : 1);
    this.spot.copy(spot);
    this.hand.copy(hand);
    this.pressure = pressure;
    this.wanted = true;
    this.punch = 0;
  }

  letGo() {
    this.wanted = false;
  }

  update(dt: number) {
    if (this.wanted) this.here = Math.min(this.here + dt / ARRIVE_SECONDS, 1);
    else {
      this.punch += dt;
      if (this.punch > PUNCH_SECONDS * 2) this.here = Math.max(this.here - dt / ARRIVE_SECONDS, 0);
      this.pressure = Math.max(this.pressure - dt / RELAX_SECONDS, 0);
    }
    this.model.visible = this.here > 0;
    if (!this.model.visible) return;

    const away = (1 - this.here) ** 2;
    const drop = DROP * Math.min(this.punch / PUNCH_SECONDS, 1);
    this.model.position.copy(this.spot).addScaledVector(this.hand, away * REACH);
    this.model.position.y += away * LIFT - drop - this.pressure * PAD_GIVE;
    this.model.rotation.set(0, Math.atan2(-this.hand.z, this.hand.x), 0);
    this.model.rotateY(TURN * Math.sign(this.model.scale.z));
    this.model.rotateZ(this.pressure * PRESS_TILT);
    for (const mesh of this.bends) mesh.morphTargetInfluences![0] = this.pressure;
    this.nail.color.set(NAIL).lerp(PRESSED_NAIL, this.pressure);
  }
}

// Squarer than a circle, with soft corners like the edge of the rubber.
function onSlice([x, y, z, height, width, angle = 0]: Slice, around: number) {
  const soften = (n: number) => Math.sign(n) * Math.abs(n) ** CORNER_POWER;
  const tilt = THREE.MathUtils.degToRad(angle);
  const rise = height * soften(Math.cos(around));
  return new THREE.Vector3(x - rise * Math.sin(tilt), y + rise * Math.cos(tilt), z + width * soften(Math.sin(around)));
}

function flexible(rest: THREE.BufferGeometry, pressed: THREE.BufferGeometry, material: THREE.Material) {
  rest.morphAttributes.position = [pressed.attributes.position];
  rest.morphAttributes.normal = [pressed.attributes.normal];
  return new THREE.Mesh(rest, material);
}

function rollPoint(point: THREE.Vector3, angle: number) {
  point.y -= KNUCKLE_Y;
  point.applyAxisAngle(WRIST_AXIS, angle);
  point.y += KNUCKLE_Y;
  return point;
}

// Match the lighting along the join once, while building the hand.
function blendThumb(thumb: THREE.BufferGeometry, hand: THREE.BufferGeometry) {
  // Undo the wrist roll so both sets of points are in the same coordinates.
  const palm = [];
  for (let i = 0; i < hand.attributes.position.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(hand.attributes.position, i);
    if (point.x < ROLL_END) continue;
    const normal = new THREE.Vector3().fromBufferAttribute(hand.attributes.normal, i);
    rollPoint(point, -WRIST_ROLL);
    normal.applyAxisAngle(WRIST_AXIS, -WRIST_ROLL);
    palm.push({ point, normal });
  }

  const { position, normal } = thumb.attributes;
  const offset = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(position, i).add(THUMB_BASE);
    if (point.x < ROLL_END) continue;
    const nearby = new THREE.Vector3();
    let weight = 0;
    let gap = 0;
    for (const sample of palm) {
      offset.subVectors(point, sample.point);
      const distance = offset.length() / THUMB_BLEND;
      if (distance >= 1) continue;
      const influence = (1 - distance * distance) ** 3;
      nearby.addScaledVector(sample.normal, influence);
      gap += offset.dot(sample.normal) * influence;
      weight += influence;
    }
    if (weight === 0) continue;
    // Keep the thumb's own shading where it stands clear of the palm.
    const own = new THREE.Vector3().fromBufferAttribute(normal, i);
    const mix = THREE.MathUtils.smoothstep(gap / weight, 0, THUMB_BLEND);
    const blended = nearby.normalize().lerp(own, mix).normalize();
    normal.setXYZ(i, blended.x, blended.y, blended.z);
  }
}

// Trace each side from tip to wrist, then join the neighbouring curves.
function sculpt(slices: Slice[], part: "hand" | "finger" | "cuff" | "sleeve" = "finger") {
  const sides = part === "cuff" ? RIBS * 4 : SIDES;
  const points: THREE.Vector3[] = [];
  const triangles: number[] = [];
  const curves = [];
  for (let side = 0; side < sides; side++) {
    const around = (side / sides) * Math.PI * 2;
    const edge = slices.map(slice => {
      const point = onSlice(slice, around);
      if (part === "hand") {
        const turn = THREE.MathUtils.smoothstep(slice[0], ROLL_START, ROLL_END);
        rollPoint(point, WRIST_ROLL * turn);
      }
      if (part === "cuff" && slice[3] > 0) {
        const rib = RIB_DEPTH * Math.cos(RIBS * around);
        point.y += rib * Math.cos(around);
        point.z += rib * Math.sin(around);
      }
      return point;
    });
    if (part === "cuff" || part === "sleeve") curves.push(edge);
    else curves.push(new THREE.CatmullRomCurve3(edge).getPoints((slices.length - 1) * STEPS_PER_SLICE));
  }
  for (let i = 0; i < curves[0].length; i++) {
    const start = points.length;
    for (let side = 0; side < sides; side++) {
      points.push(curves[side][i]);
      if (start === 0) continue;
      const a = start + side;
      const b = start + (side + 1) % sides;
      triangles.push(a - sides, b - sides, a, a, b - sides, b);
    }
  }
  const shape = new THREE.BufferGeometry().setFromPoints(points);
  shape.setIndex(triangles);
  shape.computeVertexNormals();
  return shape;
}

function fold(slice: Slice) {
  const points = [-1, 0, 1, 2, 3, 4].map(side => onSlice(slice, side * Math.PI * 2 / SIDES));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 12, FOLD_WIDTH, 5, false);
}
