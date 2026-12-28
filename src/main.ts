import * as THREE from "three";

// --- Renderer: draws the scene onto the page ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

// --- Scene: everything that exists in the world ---
const scene = new THREE.Scene();
scene.background = new THREE.Color("#e9dcc3");

// --- Camera: where we look from ---
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
camera.position.set(0, 11, 11);
camera.lookAt(0, 0, 0);

// --- Lights ---
scene.add(new THREE.HemisphereLight("#ffffff", "#c9b48f", 1.5));

const sun = new THREE.DirectionalLight("#fff1d6", 2.5);
sun.position.set(5, 10, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -8;
sun.shadow.camera.right = 8;
sun.shadow.camera.top = 8;
sun.shadow.camera.bottom = -8;
scene.add(sun);

// --- Field ---
const field = new THREE.Mesh(
  new THREE.BoxGeometry(12, 0.2, 7),
  new THREE.MeshStandardMaterial({ color: "#fbf7ec" }),
);
field.position.y = -0.1; // so the top surface sits at y = 0
field.receiveShadow = true;
scene.add(field);

// --- Ball ---
const BALL_RADIUS = 0.25;
const ball = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_RADIUS, 32, 32),
  new THREE.MeshStandardMaterial({ color: "#d9482b" }),
);
ball.position.y = BALL_RADIUS;
ball.castShadow = true;
scene.add(ball);

// --- Keep the picture matched to the window ---
function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
window.addEventListener("resize", resize);
resize();

// --- Game loop ---
// dt = seconds since the last frame.
function update(dt: number) {
  // Game logic goes here.
}

let lastTime = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - lastTime) / 1000, 0.1); // cap it after a paused tab
  lastTime = now;

  update(dt);
  renderer.render(scene, camera);
});
