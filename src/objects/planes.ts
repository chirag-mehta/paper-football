import * as THREE from "three";

// Paper planes drifting past while you are in the menu.

type Flight = { model: THREE.Mesh; path: THREE.CatmullRomCurve3; time: number; duration: number };

function foldPlane() {
  const nose = [0, 0, 1];
  const [left, right] = [[-0.6, 0.12, -0.7], [0.6, 0.12, -0.7]];
  const [foldLeft, foldRight] = [[-0.012, 0.06, -0.7], [0.012, 0.06, -0.7]];
  const keel = [0, -0.26, -0.6];
  const triangles = [nose, left, foldLeft, nose, foldRight, right, nose, foldLeft, keel, nose, keel, foldRight];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(triangles.flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
}

export class Planes {
  readonly group = new THREE.Group();
  private flights: Flight[] = [];
  launching = true; // turn off to let the last ones fly away

  constructor() {
    const geometry = foldPlane();
    ["#fffdf5", "#f4c9c0", "#c9dcef"].forEach((color, i) => {
      const material = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
      const model = new THREE.Mesh(geometry, material);
      model.castShadow = true;
      model.visible = false;
      this.group.add(model);
      this.flights.push({ model, path: this.newPath(), time: -1.5 - i * 2.6, duration: 5.5 });
    });
  }

  private newPath() {
    const side = Math.random() < 0.5 ? -1 : 1;
    const z = () => (Math.random() - 0.5) * 8;
    const y = () => 1.6 + Math.random() * 1.4;
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 13, y(), z()),
      new THREE.Vector3(side * 4, y(), z()),
      new THREE.Vector3(side * -4, y(), z()),
      new THREE.Vector3(side * -13, y(), z()),
    ]);
  }

  update(dt: number) {
    for (const flight of this.flights) {
      flight.time += dt;
      if (flight.time > flight.duration) {
        flight.model.visible = false;
        if (!this.launching) continue;
        flight.path = this.newPath();
        flight.time = -Math.random() * 4; // wait a little before the next one
      }
      if (flight.time < 0) {
        if (!this.launching) flight.time = flight.duration + 1;
        continue;
      }
      const t = flight.time / flight.duration;
      const direction = flight.path.getTangentAt(t);
      const later = flight.path.getTangentAt(Math.min(t + 0.04, 1));
      const turn = direction.x * later.z - direction.z * later.x;
      flight.model.visible = true;
      flight.path.getPointAt(t, flight.model.position);
      flight.model.lookAt(flight.model.position.clone().add(direction));
      flight.model.rotateZ(turn * 5 + Math.sin(flight.time * 2.4) * 0.12); // lean into turns
    }
  }
}
