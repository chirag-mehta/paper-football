import * as THREE from "three";
import "@fontsource/patrick-hand";
import { DOODLES, PITCH, letter, letterWidth, playerMark, wordWidth } from "./drawings";
import { Guide, TEAM_COLORS } from "./objects/guide";
import { COVER_Y, Notebook, PAGE_Y } from "./objects/notebook";
import { Paper } from "./objects/paper";
import { Pencil } from "./objects/pencil";
import { Planes } from "./objects/planes";
import { Scoreboard } from "./objects/scoreboard";
import { KEEPERS, ORDER, type Player, type Team, whyNot } from "./rules";

// --- Numbers worth playing with (seconds, unless it says otherwise) ---
const TITLE_SPEED = 17; // page units per second
const OPENING = {
  cover: [0.1, 1.3], // when the cover starts and stops turning
  camera: [0.5, 2],
  pencil: 1.2, // when the pencil comes in to draw the pitch
};
const PITCH_DRAWING_SPEED = 34;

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
const guide = new Guide(sharpness); // shows which goal is whose, and where players can go
guide.group.position.y = PAGE_Y;

const scoreboard = new Scoreboard(sharpness);
notebook.stickInside(scoreboard.mesh, 2.1, -2.8);

// The yellow pencil draws the title and the pitch. Then each player has their own.
const pencil = new Pencil(
  { ink: notebook.ink, y: COVER_Y },
  { body: "#ffb81c", lead: "#35343a", ink: "52,50,58", restZ: -1.5 },
);
pencil.aim(-1, -5);
const teamPencils: Record<Team, Pencil> = {
  1: new Pencil(
    { ink: page.ink, y: PAGE_Y + 0.01 },
    { body: TEAM_COLORS[1], lead: TEAM_COLORS[1], ink: "38,88,176", restZ: 0.7, lean: [0.6, 0.65, -0.3] },
  ),
  2: new Pencil(
    { ink: page.ink, y: PAGE_Y + 0.01 },
    { body: TEAM_COLORS[2], lead: TEAM_COLORS[2], ink: "200,48,38", restZ: -5.3, lean: [0.6, 0.65, -0.3] },
  ),
};

scene.add(desk, notebook.group, page.group, planes.group, guide.group);
scene.add(pencil.model, teamPencils[1].model, teamPencils[2].model);

// --- Game state: the facts about the current game ---
const game = {
  screen: "menu" as "menu" | "opening" | "placing" | "ready",
  time: 0, // seconds since this screen began
  names: { 1: "", 2: "" } as Record<Team, string>,
  score: { 1: 0, 2: 0 } as Record<Team, number>,
  players: [] as Player[],
  turn: 0, // how far through ORDER we are
  pointer: null as { x: number; z: number } | null, // where the mouse is on the page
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
type View = { angle: number; width: number; height: number; lookZ: number };
const VIEWS = {
  menu: { angle: 89.9, width: 9.6, height: 13, lookZ: 0 },
  play: { angle: 62, width: 12.5, height: 13.6, lookZ: -0.45 },
};
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);

function moveCamera(from: View, to: View, t: number) {
  const halfView = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const distanceFor = (view: View) =>
    Math.max(view.height, view.width / camera.aspect) / 2 / halfView;
  const angle = THREE.MathUtils.degToRad(mix(from.angle, to.angle, t));
  const distance = mix(distanceFor(from), distanceFor(to), t);
  const lookZ = mix(from.lookZ, to.lookZ, t);
  camera.position.set(0, Math.sin(angle) * distance, lookZ + Math.cos(angle) * distance);
  camera.lookAt(0, 0, lookZ);
}

// --- Menu ---
const menu = document.querySelector<HTMLFormElement>("#menu")!;
const player1Input = document.querySelector<HTMLInputElement>("#player1")!;
const player2Input = document.querySelector<HTMLInputElement>("#player2")!;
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
  game.names = { 1: player1Input.value.trim(), 2: player2Input.value.trim() };
  menu.classList.add("leaving");
  menu.inert = true;
  startOpening();
});

// --- From the menu to the pitch ---
function startOpening() {
  goTo("opening");
  planes.launching = false;
  scoreboard.show(game.names, game.score);

  pencil.stop();
  pencil.hover();
  pencil.wait(OPENING.pencil - 0.45);
  pencil.run(() => (pencil.surface = { ink: page.ink, y: PAGE_Y + 0.01 }));
  pencil.draw(PITCH, { speed: PITCH_DRAWING_SPEED, width: 0.06 });
  pencil.run(startPlacing);
  pencil.leave();

  if (lessMotion.matches) {
    game.time = 100; // skip to the end
    updateOpening();
    pencil.finish();
  }
}

// --- Placing players, one at a time ---
const hud = document.querySelector<HTMLDivElement>("#hud")!;
const turnText = document.querySelector<HTMLDivElement>("#turn")!;
const orderDots = document.querySelector<HTMLOListElement>("#order")!;
const hint = document.querySelector<HTMLDivElement>("#hint")!;

function startPlacing() {
  goTo("placing");
  guide.show(game.names);
  hud.hidden = false;
  for (const keeper of KEEPERS) addPlayer(keeper);
  startTurn();
}

function addPlayer(player: Player) {
  game.players.push(player);
  if (!player.keeper) guide.addSpacing(player);
  const { x, z, team } = player;
  teamPencils[team].draw(playerMark(player), { x, z, speed: 9, width: 0.075 });
  if (lessMotion.matches) teamPencils[team].finish();
}

function startTurn() {
  const team = ORDER[game.turn];
  for (const t of [1, 2] as Team[]) {
    if (t !== team) teamPencils[t].rest();
  }

  orderDots.replaceChildren(
    ...ORDER.map((t, i) => {
      const dot = document.createElement("li");
      dot.className = `team${t}${i < game.turn ? " done" : ""}${i === game.turn ? " now" : ""}`;
      return dot;
    }),
  );

  if (!team) {
    goTo("ready");
    guide.finishPlacing();
    renderer.domElement.style.cursor = "";
    turnText.textContent = "Both teams are ready";
    turnText.className = "";
    hint.textContent = "";
    return;
  }

  const again = ORDER[game.turn - 1] === team;
  turnText.textContent = `${game.names[team]}, place ${again ? "another" : "a"} player`;
  turnText.className = `team${team}`;
  const start = game.pointer ?? { x: 3.6, z: team === 1 ? 2.5 : -2.5 };
  teamPencils[team].aim(start.x, start.z);
}

// Turn a position on the screen into a position on the page, by shooting a
// straight line from the camera through the mouse and seeing where it lands.
const raycaster = new THREE.Raycaster();
const pagePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PAGE_Y);
function toPage(event: PointerEvent) {
  const mouse = new THREE.Vector2(
    (event.clientX / window.innerWidth) * 2 - 1,
    1 - (event.clientY / window.innerHeight) * 2,
  );
  raycaster.setFromCamera(mouse, camera);
  const hit = raycaster.ray.intersectPlane(pagePlane, new THREE.Vector3());
  return hit && { x: hit.x, z: hit.z };
}

window.addEventListener("pointermove", (event) => {
  game.pointer = toPage(event);
});

renderer.domElement.addEventListener("pointerup", (event) => {
  if (game.screen !== "placing" || event.button !== 0) return;
  game.pointer = toPage(event);
  if (!game.pointer) return;
  const { x, z } = game.pointer;
  if (whyNot(x, z, game.players)) return;
  addPlayer({ team: ORDER[game.turn], x, z, keeper: false });
  game.turn++;
  startTurn();
});

function updatePlacing() {
  moveCamera(VIEWS.play, VIEWS.play, 1);
  if (!game.pointer) return;
  const { x, z } = game.pointer;
  const team = ORDER[game.turn];
  const problem = whyNot(x, z, game.players);
  const nearPage = Math.abs(x) < 4.25 && Math.abs(z) < 6;

  if (nearPage) teamPencils[team].aim(x, z);
  guide.preview(nearPage ? { x, z, team, allowed: !problem } : null);
  hint.textContent = nearPage && problem ? problem : "";
  renderer.domElement.style.cursor = nearPage ? (problem ? "not-allowed" : "none") : "";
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

// --- Game loop ---
// dt = seconds since the last frame.
function update(dt: number) {
  game.time += dt;
  pencil.update(dt);
  teamPencils[1].update(dt);
  teamPencils[2].update(dt);
  guide.update(dt);
  planes.update(dt);
  if (game.screen === "menu") updateMenu();
  else if (game.screen === "opening") updateOpening();
  else if (game.screen === "placing") updatePlacing();
  else moveCamera(VIEWS.play, VIEWS.play, 1);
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
