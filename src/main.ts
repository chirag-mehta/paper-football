import * as THREE from "three";
import "@fontsource/patrick-hand";
import { DOODLES, PITCH, letter, letterWidth, wordWidth } from "./drawings";
import { COVER_Y, Notebook, PAGE_Y } from "./objects/notebook";
import { Paper } from "./objects/paper";
import { Pencil } from "./objects/pencil";
import { Planes } from "./objects/planes";

// --- Numbers worth playing with (seconds, unless it says otherwise) ---
const TITLE_SPEED = 17; // page units per second
const OPENING = {
  cover: [0.1, 1.3], // when the cover starts and stops turning
  camera: [0.5, 2],
  pencil: 1.2, // when the pencil comes in to draw the pitch
};
const PITCH_DRAWING_SPEED = 34;
const GRAVITY = 26;
const BOUNCE = 0.5; // how much speed the ball keeps after each bounce

// --- Renderer: draws the scene onto the page ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const sharpness = renderer.capabilities.getMaxAnisotropy();

// --- Scene: everything that exists in the world ---
const scene = new THREE.Scene();
scene.background = new THREE.Color("#2c4f49");

// --- Lights ---
scene.add(new THREE.HemisphereLight("#fffaf0", "#b9a88a", 1.1));

const sun = new THREE.DirectionalLight("#fff0d8", 2.3);
sun.position.set(-7, 12, -5);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.radius = 4;
sun.shadow.normalBias = 0.02;
sun.shadow.camera.left = sun.shadow.camera.bottom = -14;
sun.shadow.camera.right = sun.shadow.camera.top = 14;
scene.add(sun);

const fill = new THREE.DirectionalLight("#ffffff", 0.7); // softens the side facing us
fill.position.set(3, 8, 9);
scene.add(fill);

// --- Things on the desk ---
const desk = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200),
  new THREE.MeshLambertMaterial({ color: "#3a6a61" }),
);
desk.rotation.x = -Math.PI / 2;
desk.position.y = -0.02;
desk.receiveShadow = true;

const notebook = new Notebook(sharpness);
const page = new Paper(sharpness); // the pitch, waiting under the cover
page.group.position.y = PAGE_Y;
const planes = new Planes();
const pencil = new Pencil({ ink: notebook.ink, y: COVER_Y });

const BALL_RADIUS = 0.2;
const ball = new THREE.Mesh(
  new THREE.SphereGeometry(BALL_RADIUS, 32, 32),
  new THREE.MeshStandardMaterial({ color: "#d9482b", roughness: 0.5 }),
);
ball.castShadow = true;
ball.visible = false;

scene.add(desk, notebook.group, page.group, planes.group, pencil.model, ball);

// --- Game state: the facts about the current game ---
const game = {
  screen: "menu" as "menu" | "opening" | "playing",
  time: 0, // seconds since this screen began
  player1: "",
  player2: "",
  ballSpeedY: 0,
};

function goTo(screen: typeof game.screen) {
  game.screen = screen;
  game.time = 0;
}

// How far through a period are we? 0 before it, 1 after it.
function progress([start, end]: number[]) {
  return THREE.MathUtils.clamp((game.time - start) / (end - start), 0, 1);
}
const easeInOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
const mix = THREE.MathUtils.lerp;

// --- Camera: where we look from ---
// angle: 0 is level with the desk, 90 is straight above it.
// width and height: how much of the desk must fit on screen.
type View = { angle: number; width: number; height: number };
const VIEWS = {
  menu: { angle: 89.9, width: 9.6, height: 13 },
  play: { angle: 62, width: 11, height: 12.8 },
};
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);

function moveCamera(from: View, to: View, t: number) {
  const halfView = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const distanceFor = (view: View) =>
    Math.max(view.height, view.width / camera.aspect) / 2 / halfView;
  const angle = THREE.MathUtils.degToRad(mix(from.angle, to.angle, t));
  const distance = mix(distanceFor(from), distanceFor(to), t);
  camera.position.set(0, Math.sin(angle) * distance, Math.cos(angle) * distance);
  camera.lookAt(0, 0, 0);
}

// --- Menu ---
const menu = document.querySelector<HTMLFormElement>("#menu")!;
const player1Input = document.querySelector<HTMLInputElement>("#player1")!;
const player2Input = document.querySelector<HTMLInputElement>("#player2")!;
const names = document.querySelector<HTMLDivElement>("#names")!;
const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function writeWord(word: string, z: number) {
  const scale = 0.075;
  let x = (-wordWidth(word) * scale) / 2;
  for (const character of word) {
    pencil.draw(letter(character), { x, z, scale, speed: TITLE_SPEED, width: 0.095 });
    x += letterWidth(character) * scale;
  }
}

// While the menu waits, the pencil keeps doodling under the label.
let doodleCount = 0;
function doodle() {
  const x = doodleCount % 2 === 0 ? 2.1 : -2.1;
  const z = 4.35;
  if (doodleCount >= 2) pencil.rubOut(x, z, 2.5, 2.7, 0.6, 24);
  const { lines, dashed } = DOODLES[doodleCount % DOODLES.length];
  pencil.draw(lines, { x, z });
  if (dashed) pencil.draw(dashed, { x, z, dashed: true });
  pencil.wait(0.7);
  doodleCount++;
}

menu.addEventListener("submit", (event) => {
  event.preventDefault(); // stop the browser from reloading the page
  if (game.screen !== "menu") return;
  game.player1 = player1Input.value.trim();
  game.player2 = player2Input.value.trim();
  names.textContent = `${game.player1} vs ${game.player2}`;
  menu.classList.add("leaving");
  menu.inert = true;
  startOpening();
});

// --- From the menu to the pitch ---
function startOpening() {
  goTo("opening");
  planes.launching = false;

  pencil.stop();
  pencil.hover();
  pencil.wait(OPENING.pencil - 0.45);
  pencil.run(() => (pencil.surface = { ink: page.ink, y: PAGE_Y + 0.01 }));
  pencil.draw(PITCH, { speed: PITCH_DRAWING_SPEED, width: 0.06 });
  pencil.rest();
  pencil.run(kickOff);

  if (lessMotion.matches) {
    game.time = 100; // skip to the end
    updateOpening();
    pencil.finish();
  }
}

function kickOff() {
  goTo("playing");
  names.hidden = false;
  ball.visible = true;
  ball.position.set(0, lessMotion.matches ? PAGE_Y + BALL_RADIUS : 5, 0);
}

// --- What happens on each screen, every frame ---
function updateMenu() {
  moveCamera(VIEWS.menu, VIEWS.menu, 1);
  if (!pencil.busy && !lessMotion.matches) doodle();
}

function updateOpening() {
  moveCamera(VIEWS.menu, VIEWS.play, easeInOut(progress(OPENING.camera)));
  const opened = easeInOut(progress(OPENING.cover));
  notebook.open(opened);
  page.curl(opened);
}

function updatePlaying(dt: number) {
  moveCamera(VIEWS.play, VIEWS.play, 1);

  // Gravity pulls the ball down, and the page pushes it back up.
  game.ballSpeedY -= GRAVITY * dt;
  ball.position.y += game.ballSpeedY * dt;
  const ground = PAGE_Y + BALL_RADIUS;
  if (ball.position.y < ground) {
    ball.position.y = ground;
    game.ballSpeedY = game.ballSpeedY < -1 ? -game.ballSpeedY * BOUNCE : 0;
  }
}

// --- Game loop ---
// dt = seconds since the last frame.
function update(dt: number) {
  game.time += dt;
  pencil.update(dt);
  planes.update(dt);
  if (game.screen === "menu") updateMenu();
  else if (game.screen === "opening") updateOpening();
  else updatePlaying(dt);
}

// --- Keep the picture matched to the window ---
function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);

  // The form is sized in page units too, so it always lines up with the label.
  const { width, height } = VIEWS.menu;
  const unit = Math.min(window.innerHeight / height, window.innerWidth / width);
  document.documentElement.style.setProperty("--unit", `${unit * 1.026}px`);
}
window.addEventListener("resize", resize);
resize();

writeWord("Paper", -3.75);
writeWord("Football", -1.75);
if (lessMotion.matches) {
  planes.launching = false;
  doodle();
  doodle();
  pencil.hover();
  pencil.finish();
}

let lastTime = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - lastTime) / 1000, 0.1); // cap it after a paused tab
  lastTime = now;

  update(dt);
  renderer.render(scene, camera);
});
