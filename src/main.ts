import * as THREE from "three";
import "@fontsource/patrick-hand";
import type { Level } from "./brain";
import { LOOKING } from "./commentary";
import { GOALS, PITCH, playerMark } from "./drawings";
import { Balance, FLICK, STUBBORN, onlyLean } from "./flick";
import { Intro } from "./intro";
import { type Meaning, meaningOf, opensUp } from "./meaning";
import { lineUp } from "./lineup";
import { Fans } from "./objects/crowd";
import { Finger } from "./objects/finger";
import { BALL_RADIUS, Football } from "./objects/football";
import { Guide, TEAM_COLORS, benchSpot } from "./objects/guide";
import { COVER_SCALE, COVER_Y, Notebook, PAGE_Y } from "./objects/notebook";
import { PAGE_HEIGHT, PAGE_WIDTH, Paper } from "./objects/paper";
import { LENGTH as PENCIL_LENGTH, Pencil } from "./objects/pencil";
import { Ruler } from "./objects/ruler";
import { Scoreboard } from "./objects/scoreboard";
import { Sparks } from "./objects/sparks";
import {
  type Ball, FIRST_KICK, GOALS_TO_WIN, KEEPERS, MIN_DISTANCE, ORDER, type Player, type Point, type Shot, type Team,
  attackingEnd, kickOff, mayKick, otherTeam, reach, shoot, whyNot, openGoal,
} from "./rules";
import { Practice } from "./practice";
import { Mind, Rival } from "./rival";
import { Help } from "./help";
import { Coach, LESSON, goodIdea } from "./coach";
import { type Match, forgetMatch, loadMatch, loadNames, loadOpponent, saveMatch, saveNames, saveOpponent, loadTurned, saveTurned, loadKicked, saveKicked } from "./save";
import { SetPieces } from "./objects/setpieces";
import { Sound } from "./sound";
import { BIG, REAL_CHANCE, SMALL_TALK, Story } from "./story";
import { View, easeInOut } from "./view";

// --- Numbers worth playing with (seconds, unless it says otherwise) ---
const OPENING = {
  cover: [0.1, 1.3], // when the cover starts and stops turning
  camera: [0.5, 2],
  pencil: 1.2, // when the pencil comes in to draw the pitch
  fans: 1.25, // when the stands pop up, once the cover lies flat
  card: [1.3, 3.5], // when the two names come and go
};
const PONDER = { look: 0.4, sure: 0.35 }; // the computer placing a player: seconds over each idea, and over the last one
const SETTLE = 0.45; // a moment for each new player, before the next one is placed
const QUICK = { speed: 45, admire: 0.7 }; // placing everyone at once: page units per second, and a moment to look at them
const PITCH_DRAWING_SPEED = 44; // page units per second
const RULER = {
  wait: 0.5, // look at the mark first
  settle: 0.45, // the ruler arriving, and a moment to look along it
  pause: 0.5, // a moment to see what it hit
};
const ROLL = {
  slow: 3, // page units per second, as it sets off
  fast: 10,
  arriving: 5,
  speedUp: 0.2, // seconds
  slowDown: 1.6, // page units before the end
};
// A chance to score changes everything: how it looks, how it sounds and how time passes.
const CHANCE = {
  nerves: 0.3, // how tense it is before you even touch the pencil
  slowFrom: 2.6, // a shot slows down this close to the goal line, in page units
  slowest: 1.5, // page units per second
  verdict: 1.15, // seconds to take in a save or a miss
};
const FREEZE = { kick: 0.045, shot: 0.1, goal: 0.16 }; // seconds that time stands still, so you feel the hit
const FLIGHT = { // throws and corners go through the air
  wait: 0.1,
  "throw-in": { height: 0.5, perUnit: 0.13, seconds: 0.42, perUnitSeconds: 0.075 },
  corner: { height: 0.7, perUnit: 0.3, seconds: 0.6, perUnitSeconds: 0.11 },
};
const KICK_OFF = "Kick off! Play it back to your team";
const GOAL_SECONDS = 3.4;
const OLE = 3; // passes in a row before the crowd shouts at every one
const PATIENCE = 12; // seconds before the crowd claps you on
const NUDGES = [8, 18, 30]; // seconds after which the commentator says something about it
const WAVE_CHANCE = 0.3; // of a Mexican wave, on a turn where you take your time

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
sun.shadow.camera.left = sun.shadow.camera.bottom = -17;
sun.shadow.camera.right = sun.shadow.camera.top = 17;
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
const guide = new Guide(sharpness); // shows which goal is whose, and where players can go
guide.group.position.y = PAGE_Y;
const football = new Football();
football.group.position.y = PAGE_Y + 0.02;
const ruler = new Ruler(sharpness); // shows where a flick sent the ball
ruler.group.position.y = PAGE_Y;

const scoreboard = new Scoreboard(sharpness);
notebook.stickInside(scoreboard.mesh, 4.2, 0); // past the fans

// The yellow pencil draws the title and the pitch. Then each player has their own.
const pencil = new Pencil(
  { ink: notebook.ink, y: COVER_Y },
  { body: "#ffb81c", lead: "#35343a", ink: "52,50,58", restZ: -1.3 },
);
const TEAM_INK: Record<Team, string> = { 1: "38,88,176", 2: "200,48,38" };
const teamPencils: Record<Team, Pencil> = {
  1: new Pencil(
    { ink: page.ink, y: PAGE_Y + 0.01 },
    { body: TEAM_COLORS[1], lead: TEAM_COLORS[1], ink: TEAM_INK[1], restZ: 1.6, hand: true },
  ),
  2: new Pencil(
    { ink: page.ink, y: PAGE_Y + 0.01 },
    { body: TEAM_COLORS[2], lead: TEAM_COLORS[2], ink: TEAM_INK[2], restZ: -4.2, hand: true },
  ),
};

scene.add(desk, notebook.group, page.group, guide.group, football.group, ruler.group);
const fingers: Record<Team, Finger> = { 1: new Finger(TEAM_COLORS[1]), 2: new Finger(TEAM_COLORS[2]) };
scene.add(pencil.model, teamPencils[1].model, teamPencils[2].model, fingers[1].model, fingers[2].model);

const fans = new Fans(); // the crowd behind the goals
const sparks = new Sparks(PAGE_Y); // paper thrown after a goal, and the snap of a kick
const setPieces = new SetPieces(); // the corner flag, the thrower and the highlighter
setPieces.group.position.y = PAGE_Y;
scene.add(fans.group, sparks.group, setPieces.group);
const sound = new Sound();
sound.onSaid = ({ moment }) => story?.said(moment);

// --- Game state: the facts about the current game ---
const game = {
  screen: "intro" as "intro" | "menu" | "opening" | "placing" | "aiming" | "shooting" | "goal" | "won",
  time: 0, // seconds since this screen began
  level: null as Level | null, // how good the computer is, or null when two people play
  names: { 1: "", 2: "" } as Record<Team, string>,
  score: { 1: 0, 2: 0 } as Record<Team, number>,
  players: [] as Player[],
  turn: 0, // how far through ORDER we are
  filling: null as number | null, // how many players the game still has to draw, if it is placing them for you
  placed: null as (Point & { settling: boolean; time: number }) | null, // the player that was just drawn
  ball: kickOff(FIRST_KICK), // who has possession, and where
  grabbed: null as THREE.Vector2 | null, // where the mouse was when it grabbed the pencil, or null
  turning: null as number | null, // the bit of paper you turn the view by: which way it is from the ball, or null
  walking: 0, // turning with the arrow keys, from -1 (left) to 1 (right)
  pressing: false, // is a finger pushing on the pencil, yours or the computer's?
  passes: 0, // in a row, without losing the ball
  touched: 0, // when the pencil was last held, on this turn
  chance: 0, // how good a chance this is to score, from 0 to 1
  creaked: 0, // how far the pencil had leaned when it last creaked, in degrees
  freeze: 0, // seconds left of time standing still
  waveAt: Infinity, // when to start a Mexican wave, on this turn
  shot: null as (Shot & { start: Point; direction: Point; length: number; step: "mark" | "ruler" | "reading" | "flying" | "arrived"; rolled: number; meaning: Meaning; opensUp: number }) | null,
  mouseRested: 0, // seconds since it last moved
  kicks: { 1: 0, 2: 0 } as Record<Team, number>, // since you opened the game
  idea: null as Point | null, // where the drawn hand would kick or place, on this turn
  mouse: null as THREE.Vector2 | null, // where the mouse is on the screen, from -1 to 1
};

let story: Story | null = null; // what the commentator knows about this match

const balance = new Balance(); // of the pencil that is about to kick

// --- The computer: it plays red, and you play blue ---
const COMPUTER: Team = 2;
const COMPUTER_NAME = "AI"; // what players see
let rival: { hand: Rival; mind: Mind } | null = null;
const isComputer = (team: Team | undefined) => rival !== null && team === COMPUTER;

function invite(level: Level | null) {
  game.level = level;
  rival = level && { hand: new Rival(level), mind: new Mind(level, COMPUTER) };
}

function goTo(screen: typeof game.screen) {
  game.screen = screen;
  game.time = 0;
}

// How far through a period are we? 0 before it, 1 after it.
function progress([start, end]: number[]) {
  return THREE.MathUtils.clamp((game.time - start) / (end - start), 0, 1);
}

const view = new View(); // the camera
const coach = new Coach(); // shows you what to do when you are stuck
const help = new Help(); // the question mark

// --- Menu ---
const menu = document.querySelector<HTMLFormElement>("#menu")!;
const player1Input = document.querySelector<HTMLInputElement>("#player1")!;
const player2Input = document.querySelector<HTMLInputElement>("#player2")!;
const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
balance.steady = view.cutsOnly = fans.still = sparks.still = guide.still = setPieces.still = lessMotion.matches;
guide.turnedBefore = loadTurned();
coach.still = help.still = lessMotion.matches;
const kickedBefore = loadKicked();
// How long to wait before helping. Somebody who has done it before may just be thinking.
const isNew = (team: Team) => !kickedBefore && game.kicks[team] < LESSON.learned;
const patienceWith = (team: Team) => (isNew(team) ? LESSON.newcomer : LESSON.stuck);

// First the intro, then the menu, where the pencils practise little moves under the label.
const cover = { ink: notebook.ink, y: COVER_Y };
teamPencils[1].surface = teamPencils[2].surface = cover;
football.group.position.y = COVER_Y + 0.02;
const intro = new Intro({ pencil, finger: fingers[1], notebook, ruler, sparks, sound, view, coach, onGlass }, () => {
  goTo("menu");
  renderer.domElement.style.cursor = "";
  menu.hidden = false;
  player1Input.focus();
});
scene.add(intro.ball.group);
renderer.domElement.style.cursor = "pointer"; // a click does something, anywhere
const practice = new Practice(pencil, teamPencils, football);
for (const event of ["pointerdown", "keydown"]) window.addEventListener(event, () => intro.click());
[player1Input.value, player2Input.value] = Object.values(loadNames());

// Against the computer, or against a friend? The second line of the label changes with it.
const choices = menu.elements as HTMLFormControlsCollection & { players: RadioNodeList; level: RadioNodeList };
const levelRow = document.querySelector<HTMLElement>("#levels")!;
function chooseOpponent() {
  const alone = choices.players.value === "1";
  levelRow.hidden = !alone;
  player2Input.closest("label")!.hidden = alone;
  player2Input.disabled = alone;
}
const lastOpponent = loadOpponent();
choices.players.value = lastOpponent.computer ? "1" : "2";
choices.level.value = lastOpponent.level;
menu.addEventListener("change", chooseOpponent);
chooseOpponent();

menu.addEventListener("submit", (event) => {
  event.preventDefault(); // stop the browser from reloading the page
  if (game.screen !== "menu") return;
  const alone = choices.players.value === "1";
  const level = choices.level.value as Level;
  const names = { 1: player1Input.value.trim(), 2: player2Input.value.trim() };
  saveNames(names);
  saveOpponent({ computer: alone, level });
  invite(alone ? level : null);
  game.names = alone ? { ...names, [COMPUTER]: COMPUTER_NAME } : names;
  startOpening(lessMotion.matches);
});

// --- From the menu to the pitch ---
function startOpening(instantly: boolean) {
  goTo("opening");
  menu.classList.add("leaving");
  menu.inert = true;
  showScore();
  notebook.putOnCover(intro.ball.group);

  // Everything moves from the cover to the page.
  football.rubOut();
  ruler.group.position.y = PAGE_Y;
  for (const team of [1, 2] as Team[]) {
    teamPencils[team].stop();
    teamPencils[team].rest();
    teamPencils[team].run(() => (teamPencils[team].surface = { ink: page.ink, y: PAGE_Y + 0.01 }));
  }
  followMatch();
  for (const team of [1, 2] as Team[]) versus.querySelector(`.team${team}`)!.textContent = game.names[team];

  pencil.stop();
  pencil.rest();
  pencil.wait(OPENING.pencil - 0.45);
  pencil.run(() => (pencil.surface = { ink: page.ink, y: PAGE_Y + 0.01 }));
  pencil.draw(PITCH, { speed: PITCH_DRAWING_SPEED, width: 0.06 });
  for (const goal of GOALS) pencil.drawGoal(goal, PITCH_DRAWING_SPEED);
  pencil.run(startPlacing);
  pencil.leave();

  if (instantly) {
    game.time = 100; // skip to the end
    for (const team of [1, 2] as Team[]) teamPencils[team].finish();
    updateOpening();
    pencil.finish();
  }
}

// The two names, like at the start of a match on TV.
const versus = document.querySelector<HTMLDivElement>("#versus")!;

// --- Placing players, one at a time ---
const hud = document.querySelector<HTMLDivElement>("#hud")!;
const turnText = document.querySelector<HTMLDivElement>("#turn")!;
const hint = document.querySelector<HTMLDivElement>("#hint")!;
const scoreText = document.querySelector<HTMLDivElement>("#score")!; // the note is out of sight while kicking
const goalText = document.querySelector<HTMLDivElement>("#goal")!;

function announceTurn(team: Team, text: string) {
  const label = document.createElement("span"); // a new element, so its pop animation replays
  label.className = `team${team}`;
  label.textContent = text;
  turnText.replaceChildren(label);
}

function startPlacing() {
  goTo("placing");
  football.group.position.y = PAGE_Y + 0.02;
  sound.setMood("placing");
  guide.show(game.names);
  hud.hidden = false;
  resetButton.hidden = help.button.hidden = false;
  for (const keeper of KEEPERS) addPlayer(keeper);
  startTurn();
}

function addPlayer(player: Player, speed = 9) {
  game.players.push(player);
  const { x, z, team } = player;
  teamPencils[team].draw(playerMark(player), { x, z, speed, width: 0.075 });
  if (lessMotion.matches) teamPencils[team].finish();
}

function startTurn() {
  const team = ORDER[game.turn];
  game.touched = game.time;
  game.idea = null;
  coach.rest();
  guide.preview(null);
  hint.textContent = "";
  for (const t of [1, 2] as Team[]) {
    if (t !== team) teamPencils[t].rest();
  }

  guide.showBench(game.turn, game.turn);
  quickButton.hidden = !team;
  const us = rival ? "me" : "us";
  quickButton.querySelector("span")!.textContent = `Place ${game.turn > (rival ? 1 : 0) ? "the rest" : "them"} for ${us}`;

  if (!team) {
    guide.finishPlacing();
    startMatch("Kick off! Push the pencil away from you, and the ball shoots back to your team"); // you always start
    return;
  }

  saveMatch(game);
  if (game.turn % 4 === 0) sound.say([{ moment: "placing", us: team, weight: SMALL_TALK }]);
  const number = ORDER.slice(0, game.turn).filter((t) => t === team).length;
  const total = ORDER.filter((t) => t === team).length;
  const who = isComputer(team) ? `${COMPUTER_NAME} places` : rival ? "Place" : `${game.names[team]}, place`;
  announceTurn(team, `${who} player ${number + 1} of ${total}`);
  if (number === 0 && !isComputer(team)) hint.textContent = "Click where you want them on the pitch";
  const { x, z } = benchSpot(team, number);
  teamPencils[team].aim(x + 0.35, z);
  if (isComputer(team)) ponder();
}

// The computer looks at a few spots, with its pencil above the page, before it settles on the best one.
let pondering: { spots: Point[]; time: number } | null = null;
async function ponder() {
  const { turn, players } = game;
  pondering = null;
  renderer.domElement.style.cursor = "";
  const spots = await rival!.mind.place(players, ORDER.slice(turn));
  if (game.screen !== "placing" || game.filling !== null || game.turn !== turn) return; // too late
  pondering = { spots: spots.reverse(), time: 0 };
}

function updatePondering(dt: number) {
  if (!pondering) return;
  const { spots } = pondering;
  pondering.time += dt;
  const looks = (spots.length - 1) * PONDER.look;
  const spot = spots[Math.min(Math.floor(pondering.time / PONDER.look), spots.length - 1)];
  teamPencils[COMPUTER].aim(spot.x, spot.z);
  guide.preview({ ...spot, team: COMPUTER, allowed: true });
  if (pondering.time < looks + PONDER.sure) return;
  pondering = null;
  putDown(spot);
}

// For anyone who can't wait to kick: both pencils place everyone who is left, at the same time.
const quickButton = document.querySelector<HTMLButtonElement>("#quick")!;
quickButton.addEventListener("click", async () => {
  if (game.screen !== "placing" || game.filling !== null) return;
  let done = game.turn + (game.placed?.settling ? 1 : 0); // someone may still be on their way
  game.placed = null;
  coach.rest();
  quickButton.hidden = true;
  guide.preview(null);
  hint.textContent = "";
  renderer.domElement.style.cursor = "";
  announceTurn(ORDER[game.turn], "Here they come!");
  game.filling = ORDER.length - done;
  pondering = null;
  const order = ORDER.slice(done);
  for (const player of rival ? await rival.mind.everyone(game.players, order) : lineUp(game.players, order)) {
    addPlayer(player, QUICK.speed);
    teamPencils[player.team].run(() => {
      sparks.snap(player, player.team);
      sound.place();
      guide.showBench(++done, -1);
      game.filling!--;
      game.time = 0;
    });
  }
  for (const team of [1, 2] as Team[]) teamPencils[team].rest();
});

function updateFilling() {
  if (game.filling || game.time < QUICK.admire) return;
  game.filling = null;
  game.turn = ORDER.length;
  startTurn();
}

// Turn a position on the screen into a position on the page, by shooting a
// straight line from the camera through the mouse and seeing where it lands.
const raycaster = new THREE.Raycaster();
const pagePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PAGE_Y);
function onPage(spot: THREE.Vector2 | null) {
  if (!spot) return null;
  raycaster.setFromCamera(spot, view.camera);
  return raycaster.ray.intersectPlane(pagePlane, new THREE.Vector3());
}

function trackMouse(event: PointerEvent) {
  game.mouse = new THREE.Vector2(
    (event.clientX / window.innerWidth) * 2 - 1,
    1 - (event.clientY / window.innerHeight) * 2,
  );
  game.mouseRested = 0;
}
window.addEventListener("pointermove", trackMouse);

renderer.domElement.addEventListener("pointerup", (event) => {
  trackMouse(event);
  if (event.button === 0 && game.screen === "placing") placePlayer();
});
renderer.domElement.addEventListener("pointerdown", (event) => {
  trackMouse(event);
  if (event.button !== 0 || game.screen !== "aiming" || isComputer(game.ball.team)) return;
  if (overPencil()) game.grabbed = game.mouse!.clone();
  else game.turning = mouseFromBall();
});
// Let go before the pencil slips, and nothing happens.
for (const lifted of ["pointerup", "pointercancel", "blur"]) {
  window.addEventListener(lifted, () => (game.grabbed = game.turning = null));
}

// --- Turning the view around the ball, to line up a kick ---
const WALK = { speed: 1.9, ease: 9 }; // with the arrow keys, in radians a second
const FASTEST_TURN = 0.3; // radians a frame, for when the mouse crosses the ball
const walkKeys = { ArrowLeft: 1, ArrowRight: -1 } as Record<string, number>;
const held = new Set<string>();
window.addEventListener("keydown", ({ key }) => key in walkKeys && held.add(key));
window.addEventListener("keyup", ({ key }) => held.delete(key));
window.addEventListener("blur", () => held.clear());

// Which way is the paper under the mouse, seen from the ball?
function mouseFromBall() {
  const spot = onPage(game.mouse);
  if (!spot || Math.hypot(spot.x - game.ball.x, spot.z - game.ball.z) < 0.3) return null;
  return Math.atan2(spot.x - game.ball.x, spot.z - game.ball.z);
}

function updateTurning(dt: number) {
  const mayTurn = !game.grabbed && !isComputer(game.ball.team) && !resetQuestion.open;
  const wanted = mayTurn ? [...held].reduce((sum, key) => sum + walkKeys[key], 0) : 0;
  game.walking = THREE.MathUtils.damp(game.walking, wanted, WALK.ease, dt);
  let angle = Math.abs(game.walking) > 0.01 ? game.walking * WALK.speed * dt : 0;
  // The paper sticks to the mouse, as if you turned the notebook with your hand.
  const now = game.turning === null ? null : mouseFromBall();
  if (now !== null) {
    const behind = game.turning! - now;
    angle += THREE.MathUtils.clamp(Math.atan2(Math.sin(behind), Math.cos(behind)), -FASTEST_TURN, FASTEST_TURN);
  }
  if (angle) view.turn(angle);
  const turning = now !== null || wanted !== 0;
  if (turning) game.touched = game.time; // you are busy, so nobody hurries you
  if (Math.abs(view.turned) > 0.3 && !guide.turnedBefore) {
    guide.turnedBefore = true;
    saveTurned();
  }
  guide.turn(mayTurn && !coach.showing ? game.ball : null, view.heading, turning);
}

function placePlayer() {
  const spot = onPage(game.mouse);
  if (game.filling !== null || game.placed?.settling || isComputer(ORDER[game.turn])) return;
  if (spot && !whyNot(spot.x, spot.z, game.players)) putDown(spot);
}

function putDown(spot: Point) {
  addPlayer({ team: ORDER[game.turn], x: spot.x, z: spot.z, keeper: false });
  game.placed = { x: spot.x, z: spot.z, settling: true, time: 0 };
  coach.rest();
  guide.preview(null);
  hint.textContent = "";
  renderer.domElement.style.cursor = "";
}

// The new player gets a moment of its own: the pencil finishes it, it lands with a little snap,
// and the pencil moves away. Only then is it the next player's turn.
function settle(dt: number) {
  const placed = game.placed!;
  const team = ORDER[game.turn];
  if (teamPencils[team].busy) return;
  if (placed.time === 0) {
    sparks.snap(placed, team);
    sound.place();
    guide.showBench(game.turn + 1, -1);
    teamPencils[team].rest();
  }
  placed.time += dt;
  if (placed.time < SETTLE) return;
  placed.settling = false;
  game.turn++;
  startTurn();
}

function updatePlacing(dt: number) {
  if (game.filling !== null) return updateFilling();
  if (game.placed?.settling) return settle(dt);
  if (isComputer(ORDER[game.turn])) return updatePondering(dt);
  if (showPlacing(dt)) return;
  const spot = onPage(game.mouse);
  if (!spot) return;
  const { x, z } = spot;

  // Don't offer the next player on top of the last one. Wait for the mouse to move on.
  if (game.placed) {
    if (Math.hypot(x - game.placed.x, z - game.placed.z) < MIN_DISTANCE) return;
    game.placed = null;
  }

  const team = ORDER[game.turn];
  const problem = whyNot(x, z, game.players);
  const nearPage = Math.abs(x) < PAGE_WIDTH / 2 && Math.abs(z) < PAGE_HEIGHT / 2;

  if (nearPage) teamPencils[team].aim(x, z);
  guide.preview(nearPage ? { x, z, team, allowed: !problem } : null);
  hint.textContent = nearPage && problem ? problem : "";
  renderer.domElement.style.cursor = nearPage ? (problem ? "not-allowed" : "none") : "";
}

// Nobody is placing anyone? Then a drawn hand carries the next player onto the pitch.
function showPlacing(dt: number) {
  const team = ORDER[game.turn];
  const waited = Math.min(game.time - game.touched, game.mouseRested + patienceWith(team) - LESSON.still);
  const show = coach.place(waited, patienceWith(team), dt);
  if (!show) return false;
  game.idea ??= lineUp(game.players, ORDER.slice(game.turn))[0];
  const from = benchSpot(team, ORDER.slice(0, game.turn).filter((t) => t === team).length);
  const x = THREE.MathUtils.lerp(from.x, game.idea.x, show.carried);
  const z = THREE.MathUtils.lerp(from.z, game.idea.z, show.carried);
  coach.point(onGlass(new THREE.Vector3(x, PAGE_Y, z)));
  guide.preview(show.carrying ? { x, z, team, allowed: true } : null);
  teamPencils[team].aim(x + 0.35 * (1 - show.carried), z);
  renderer.domElement.style.cursor = "";
  return true;
}

// Where on the screen is this, in pixels from the top left?
function onGlass(point: THREE.Vector3) {
  const { x, y } = point.clone().project(view.camera);
  return { x: ((x + 1) / 2) * window.innerWidth, y: ((1 - y) / 2) * window.innerHeight };
}

function startMatch(message: string) {
  game.passes = 0;
  followMatch();
  blowWhistle("long");
  story = new Story(game.players);
  sound.say([{ moment: "opening", us: game.ball.team, weight: BIG }]);
  giveBall(game.ball, message);
}

// The banners, the tempo and the empty seats all depend on the score.
function followMatch() {
  fans.follow(game.names, game.score, GOALS_TO_WIN);
  sound.follow(game.score[1] + game.score[2]);
}
function sing(team: Team | null) {
  sound.sing(team);
  fans.singing = team;
}

// The referee: a sound, and a little whistle that shakes on screen.
const whistle = document.querySelector<HTMLDivElement>("#whistle")!;
function blowWhistle(kind: "short" | "long" | "end") {
  sound.whistle(kind);
  whistle.classList.remove("blowing");
  void whistle.offsetWidth; // makes the browser notice, so the animation starts again
  whistle.classList.add("blowing");
}

// --- Playing: whoever has the ball flicks their pencil ---
function giveBall(ball: Ball, message: string) {
  const { team } = ball;
  game.ball = ball;
  saveMatch(game);
  game.grabbed = game.turning = null;
  game.pressing = false;
  balance.reset();
  goTo("aiming");
  sound.setMood("playing");
  sparks.clearPaper();
  sing(team);
  game.touched = 0;
  game.idea = null;
  coach.rest();
  const computer = isComputer(team);
  game.waveAt = !computer && Math.random() < WAVE_CHANCE ? 3.5 : Infinity;

  const chance = openGoal(ball, game.players) >= REAL_CHANCE;
  const winning = chance && game.score[team] === GOALS_TO_WIN - 1;
  game.chance = winning ? 1 : chance ? 0.7 : ball.restart === "corner" ? 0.35 : 0;
  setPieces.prepare(ball, chance);
  sound.say(story!.look(ball, game.score), { patience: LOOKING });
  announceTurn(team, whoseTurn(team, chance, winning));
  hud.classList.toggle("chance", chance);
  hint.textContent = computer && message === KICK_OFF ? "" : message;
  if (ball.restart === "corner") shout("Corner!", team);
  if (ball.restart === "throw-in") shout("Throw-in!", team);
  scoreText.hidden = false;
  hud.classList.add("kicking");
  teamPencils[otherTeam(team)].rest();
  if (computer) {
    view.watch(ball);
    rival!.hand.reset();
    rival!.mind.kick(ball, game.players).then((ideas) => {
      if (game.ball === ball && game.screen === "aiming") rival!.hand.decide(ideas, ball, chance);
    });
  } else view.kick(ball);
  football.place(ball);
  guide.kickOff(ball.restart === "kick-off" ? team : null);
}

function whoseTurn(team: Team, chance: boolean, winning: boolean) {
  const name = game.names[team];
  if (isComputer(team)) return winning ? `${name} could win it!` : chance ? `${name} has a chance!` : `${name}'s turn`;
  if (rival) return winning ? "This could win it!" : chance ? "A chance to score!" : "Your turn";
  return winning ? `${name}, this could win it!` : chance ? `${name}, a chance to score!` : `${name}'s turn`;
}

// Is the mouse on the pencil of whoever has the ball?
function overPencil() {
  if (!game.mouse || isComputer(game.ball.team)) return false;
  const pencil = teamPencils[game.ball.team];
  if (pencil.busy) return false;
  const onScreen = (point: THREE.Vector3) => {
    const { x, y } = point.project(view.camera);
    return new THREE.Vector3((x * window.innerWidth) / 2, (y * window.innerHeight) / 2, 0);
  };
  const { x, z } = game.ball;
  const body = new THREE.Line3(onScreen(new THREE.Vector3(x, PAGE_Y, z)), onScreen(pencil.top));
  const mouse = new THREE.Vector3((game.mouse.x * window.innerWidth) / 2, (game.mouse.y * window.innerHeight) / 2, 0);
  const nearest = body.closestPointToPoint(mouse, true, new THREE.Vector3());
  return nearest.distanceTo(mouse) < window.innerHeight * 0.075;
}

// Where your hand wants the pencil: straight up, or leaning the way you drag.
function handWants() {
  const wanted = new THREE.Vector2();
  const { grabbed, mouse } = game;
  if (!grabbed || !mouse) return wanted;
  // Your hand moves at the height of the pencil's top, so the pencil stays right under the mouse.
  const from = view.onGlass(grabbed, PAGE_Y + PENCIL_LENGTH);
  const to = view.onGlass(mouse, PAGE_Y + PENCIL_LENGTH);
  if (!from || !to) return wanted;
  wanted.set(to.x - from.x, to.z - from.z);
  const reach = Math.min(wanted.length() / PENCIL_LENGTH, 1);
  return wanted.setLength(Math.min(THREE.MathUtils.radToDeg(Math.asin(reach)), FLICK.farthest));
}

// You hold the top of the pencil and press. Lean it one way, and the tip wants to shoot out the other way.
function updateAiming(dt: number) {
  updateTurning(dt);
  const { team, x, z } = game.ball;
  const pencil = teamPencils[team];
  const computer = isComputer(team);
  const { wanted, pressing } = computer
    ? rival!.hand.update(pencil.busy ? 0 : dt)
    : { wanted: handWants(), pressing: game.grabbed !== null };
  if (pressing && !game.pressing) {
    balance.hold();
    game.creaked = 0;
    sound.grab();
  }
  game.pressing = pressing;

  // At a kick-off, a pencil that waits nods the way it may lean, to show you.
  const forward = onlyLean(game.ball);
  if (forward && !pressing && !computer) wanted.y = forward * (lessMotion.matches ? 6 : 6 + 5 * Math.sin(game.time * 3));
  guide.refuse(forward ? THREE.MathUtils.clamp((-wanted.y * forward - STUBBORN) / 8, 0, 1) : 0);
  showKick(wanted, pressing, dt);
  balance.update(wanted, pressing, forward, dt);

  // Take your time, and the crowd entertains itself. Take longer, and it claps you on.
  if (pressing) {
    game.touched = game.time;
    game.waveAt = Infinity;
  }
  if (game.time > game.waveAt) {
    game.waveAt = Infinity;
    fans.wave();
    sound.gasp();
  }
  const corner = game.ball.restart === "corner"; // everyone claps along to a corner
  const waited = game.time - game.touched;
  if (NUDGES.some((nudge) => waited > nudge && waited - dt <= nudge)) sound.say(story!.wait(game.ball));
  sound.clap(!pressing && (corner || waited > PATIENCE));

  const { angle, away, pressure } = balance;
  const near = Math.min(angle / balance.limit, 1);
  feelTension(Math.max(pressure * (0.35 + 0.65 * near), game.chance * CHANCE.nerves));
  sound.heart = game.chance * (0.35 + 0.65 * pressure);
  view.push = THREE.MathUtils.damp(view.push, pressure * (0.5 + game.chance * 0.5), 6, dt);
  if (pressing && angle > game.creaked + 2.5) {
    game.creaked = angle;
    sound.creak(near);
  }

  const tilt = THREE.MathUtils.degToRad(angle);
  pencil.hold(x, z, new THREE.Vector3(away.x * Math.sin(tilt), Math.cos(tilt), away.y * Math.sin(tilt)));
  if (!pencil.busy) {
    const spot = pencil.top;
    if (!pressing) spot.y += 0.22 + Math.sin(game.time * 3) * 0.05; // hovering, ready to press
    const left = goalOnTheRight(game.ball); // never cover the goal with your hand
    const side = computer ? -1 : 1; // the computer sits across the table
    if (coach.aside > 0.01) spot.addScaledVector(view.onScreen(left ? -1 : 1, 0, 0), coach.aside * 1.5);
    fingers[team].press(spot, view.onScreen((left ? -0.8 : 0.8) * side, 0, 0.6 * side), pressure, left);
  }
  const holding = game.grabbed || game.turning !== null;
  renderer.domElement.style.cursor = computer ? "" : holding ? "grabbing" : overPencil() ? "grab" : "ew-resize";

  const { direction } = balance;
  if (!pressing || !balance.slips) return;
  if (mayKick(game.ball, direction)) flick(direction);
  else if (!forward && !computer) hint.textContent = "Aim onto the pitch";
}

// Nobody is kicking? Then a drawn hand leans the pencil, and an arrow shows which way the ball would go.
function showKick(wanted: THREE.Vector2, pressing: boolean, dt: number) {
  const { ball } = game;
  const { team } = ball;
  if (pressing || isComputer(team) || teamPencils[team].busy) {
    coach.stop();
    // Your first few times, the arrow is there while you do it yourself.
    const learning = pressing && !isComputer(team) && isNew(team) && balance.angle > 3;
    guide.way(learning ? ball : null, balance.direction, 0.7, balance.pressure, team);
    if (pressing) coach.soon = false;
    return;
  }
  const show = coach.kick(game.time - game.touched, patienceWith(team), dt);
  if (!show) return guide.way(null);
  game.idea ??= goodIdea(ball, game.players, game.chance >= 0.7);
  wanted.set(-game.idea.x, -game.idea.z).multiplyScalar(show.lean * LESSON.lean);
  guide.way(ball, game.idea, show.arrow, show.fade, team);
  coach.point(onGlass(teamPencils[team].top));
}

// From the edge of the pitch we look across the box, so the goal is on one side.
function goalOnTheRight({ team, restart, x }: Ball) {
  if (restart !== "corner" && restart !== "throw-in") return false;
  return x * attackingEnd(team) < 0;
}

// Everyone holds their breath: the crowd rises, the music sinks and the edges go dark.
const tension = document.querySelector<HTMLDivElement>("#tension")!;
function feelTension(strain: number) {
  sound.tension(strain);
  fans.tension = strain;
  tension.style.opacity = String(strain ** 2);
}

function flick(direction: Point) {
  guide.kickOff(null);
  guide.turn(null);
  const { team, x, z } = game.ball;
  const start = { x, z };
  if (!isComputer(team) && ++game.kicks[team] === LESSON.learned) saveKicked();
  help.button.classList.remove("waving");
  coach.rest();
  guide.way(null);
  const shot = shoot(game.ball, direction, game.players);
  const length = Math.hypot(shot.end.x - x, shot.end.z - z);
  const flies = game.ball.restart === "throw-in" || game.ball.restart === "corner";
  game.shot = {
    ...shot, start, direction, length, step: "mark",
    rolled: flies ? 0 : Math.min(FLICK.mark + BALL_RADIUS, length),
    meaning: meaningOf(game.ball, direction, game.players),
    opensUp: opensUp(game.ball, direction, shot, game.players),
  };
  goTo("shooting");
  saveShot(shot);
  hint.textContent = "";
  game.grabbed = null;
  renderer.domElement.style.cursor = "";
  teamPencils[team].slip(start, direction, Math.min(FLICK.mark, length), page.shots, view.onScreen(1, 0, 0));
  fingers[team].letGo();
  feelTension(0);
  sing(null); // everyone watches the ball
  sound.clap(false);
  sound.kick();
  sparks.snap(start, team);
  setPieces.release();
  sound.heart = 0;
  view.push = 0;
  const shooting = game.shot.meaning === "shot";
  sound.say(story!.strike(game.ball, game.shot.meaning, reach(game.ball, direction)), { room: secondsToLand(game.shot) });
  sparks.puff(start, direction, shooting ? 1 : 0.4);
  view.jolt(direction, shooting ? 0.34 : 0.16);
  game.freeze = shooting ? FREEZE.shot : FREEZE.kick;
  if (flies) football.face(direction);
  else football.strike(start, direction, game.shot.rolled); // it stops just past the mark, so you can still see the line
}

// About how long the ball takes to get there, so the commentator knows how much time he has.
function secondsToLand({ length, meaning }: Shot & { length: number; meaning: Meaning }) {
  const { restart } = game.ball;
  if (restart === "throw-in" || restart === "corner") {
    return FLIGHT.wait + FLIGHT[restart].seconds + length * FLIGHT[restart].perUnitSeconds;
  }
  return RULER.wait + RULER.settle + 0.2 + length / 8 + (meaning === "shot" ? 0.9 : 0);
}

// Save what the kick leads to straight away, so nobody can take it back by reloading.
function saveShot({ result }: Shot) {
  if (result.kind === "ball") return saveMatch({ ...game, ball: result.ball });
  const { scorer } = result;
  const score = { ...game.score, [scorer]: game.score[scorer] + 1 };
  if (score[scorer] >= GOALS_TO_WIN) forgetMatch();
  else saveMatch({ ...game, score, ball: kickOff(otherTeam(scorer)) });
}

// Carry on from a saved match, without the intro.
function resume({ level, names, score, players, ball }: Match) {
  intro.finish();
  invite(level);
  game.names = level ? { ...names, [COMPUTER]: COMPUTER_NAME } : names; // older matches called it something else
  game.score = score;
  startOpening(true);
  for (const player of players.slice(KEEPERS.length)) addPlayer(player);
  for (const team of [1, 2] as Team[]) teamPencils[team].finish();
  // The ball must point at the players on the page.
  game.players = players;
  game.turn = players.length - KEEPERS.length;
  if (game.turn < ORDER.length) return startTurn();
  guide.finishPlacing();
  quickButton.hidden = true;
  story = new Story(players);
  sound.say([{ moment: "resume", us: ball.team, weight: BIG }]);
  giveBall(ball, ball.restart === "kick-off" ? KICK_OFF : "Welcome back!");
}

// First the mark, then the ruler, then read along the ruler to see where the ball went.
function updateShooting(dt: number) {
  const shot = game.shot!;
  const { start, direction, length } = shot;

  // Throws and corners don't need the ruler. You see them fly.
  const { restart } = game.ball;
  if (shot.step === "mark" && (restart === "throw-in" || restart === "corner")) {
    if (game.time < FLIGHT.wait) return;
    shot.step = "flying";
    game.time = 0;
    sound.whoosh();
    teamPencils[game.ball.team].rest();
    if (!view.canSee(shot.end)) view.wholePitch();
  }
  if (shot.step === "flying" && (restart === "throw-in" || restart === "corner")) {
    const { height, perUnit, seconds, perUnitSeconds } = FLIGHT[restart];
    const t = Math.min(game.time / (seconds + length * perUnitSeconds), 1);
    const spot = { x: start.x + direction.x * length * t, z: start.z + direction.z * length * t };
    football.flyTo(spot, 4 * t * (1 - t) * (height + length * perUnit), dt);
    if (t < 1) return;
    shot.step = "arrived";
    game.time = 0;
    arrive(shot);
  }

  if (shot.step === "mark" && game.time > RULER.wait) {
    shot.step = "ruler";
    teamPencils[game.ball.team].rest();
    if (!view.canSee(shot.end)) view.wholePitch(); // always see where it goes
  }
  if (shot.step === "ruler") {
    shot.step = "reading";
    game.time = 0;
    ruler.lay(start, direction, length);
    sound.ruler();
    if (shot.meaning === "shot") sound.gasp(); // whether or not it goes in
  }
  if (shot.step === "reading" && game.time > RULER.settle) {
    const left = length - shot.rolled;
    const speed = Math.min(
      THREE.MathUtils.lerp(ROLL.slow, ROLL.fast, Math.min((game.time - RULER.settle) / ROLL.speedUp, 1)),
      THREE.MathUtils.lerp(ROLL.arriving, ROLL.fast, Math.min(left / ROLL.slowDown, 1)),
    );
    // A shot slows down as it gets near the goal, while a heart beats faster. Goals, saves and
    // near misses all start the same way, so you only find out at the very end.
    const at = { x: start.x + direction.x * shot.rolled, z: start.z + direction.z * shot.rolled };
    const toGoal = Math.abs(attackingEnd(game.ball.team) - at.z);
    // It looked like a pass, but now nobody is left between the ball and the goal.
    if (shot.meaning !== "shot" && shot.rolled >= shot.opensUp) {
      shot.meaning = "shot";
      sound.gasp();
      sound.say([{ moment: "goalward", us: game.ball.team, weight: BIG }], { room: (length - shot.rolled) / 3 });
    }
    const shooting = shot.meaning === "shot";
    const suspense = shooting ? THREE.MathUtils.clamp(1 - (toGoal - 0.5) / (CHANCE.slowFrom - 0.5), 0, 1) : 0;
    if (shooting) {
      if (isComputer(game.ball.team)) view.watch({ ...game.ball, ...at }, true); // stay in our own seat, and see it coming
      else view.chase(at, direction);
      feelTension(0.25 + suspense * 0.6);
      sound.heart = 0.3 + suspense * 0.7;
    }
    const before = shot.rolled;
    shot.rolled = Math.min(shot.rolled + THREE.MathUtils.lerp(speed, CHANCE.slowest, suspense ** 0.5) * dt, length);
    if (Math.floor(shot.rolled * 2) > Math.floor(before * 2)) sound.tick(shot.rolled);
    football.rollTo({ x: start.x + direction.x * shot.rolled, z: start.z + direction.z * shot.rolled }, dt);
    if (shot.rolled === length) {
      shot.step = "arrived";
      game.time = 0;
      arrive(shot);
    }
  }
  const shotMissed = shot.meaning === "shot" && shot.result.kind === "ball";
  if (shot.step === "arrived" && game.time > (shotMissed ? CHANCE.verdict : shot.result.kind === "goal" ? 0.3 : RULER.pause)) {
    ruler.lift();
    finishShot(shot);
  }
}

// What the ball does when it gets there.
function arrive({ result, end }: Shot) {
  const { direction, meaning } = game.shot!;
  football.stop();
  sound.heart = 0;
  feelTension(0);
  sound.say(story!.land(game.ball, game.shot!, meaning, game.score));
  if (result.kind === "goal") {
    sparks.snap(end, result.scorer);
    football.hitNet(direction);
    sound.net();
    sound.roar();
    view.jolt(direction, 0.5);
    game.freeze = FREEZE.goal;
    return;
  }
  const { player, team, restart } = result.ball;
  if (meaning === "shot") {
    // So close to a goal, and then not. Say which way it went.
    const saved = player?.keeper && !restart;
    shout(saved ? "Saved!" : restart ? "So close!" : team === game.ball.team ? "Still alive!" : "Blocked!", saved ? team : game.ball.team);
    sound.groan();
    if (saved) fans.celebrate(team, 1.2);
    if (!restart) {
      sound.thud();
      view.jolt(direction, 0.28);
    }
  } else if (!restart) sound.thud(team === game.ball.team ? 0.4 : 0.7);
  if (restart || !player) {
    football.rubOut(); // out of play. It is drawn again where play restarts
    return;
  }
  const stolen = team !== game.ball.team;
  football.caught(player, stolen);
  if (stolen) sparks.snap(player, team);
}

// One or two big words that come and go.
const shoutText = document.querySelector<HTMLDivElement>("#shout")!;
function shout(words: string, team: Team) {
  const line = document.createElement("span"); // a new element, so its animation replays
  line.className = `team${team}`;
  line.textContent = words;
  shoutText.replaceChildren(line);
}

function finishShot({ result }: Shot) {
  if (result.kind === "ball") {
    const message = describe(result.ball);
    react(result.ball);
    giveBall(result.ball, game.passes >= OLE ? `Olé! ${game.passes} passes in a row` : message);
    return;
  }
  const { scorer } = result;
  const own = scorer !== game.ball.team;
  game.score[scorer]++;
  showScore();
  announceTurn(scorer, own ? "Own goal!" : rival && scorer !== COMPUTER ? "You score!" : `${game.names[scorer]} scores!`);
  goalText.className = `team${scorer}`;
  goalText.hidden = false;
  game.ball = kickOff(otherTeam(scorer));
  game.passes = 0;
  goTo("goal");
  followMatch();
  sound.setMood("goal");
  sing(scorer);
  blowWhistle("long");
  fans.celebrate(scorer, GOAL_SECONDS + 0.5);
  sparks.throwPaper(attackingEnd(scorer), scorer);
  view.wholePitch();
  hud.classList.remove("kicking");
  scoreText.hidden = true; // the note inside the cover is in view again
}

// What the referee and the crowd make of it.
function react({ team, restart }: Ball) {
  const kicker = game.ball.team;
  const kept = team === kicker && !restart;
  game.passes = kept ? game.passes + 1 : 0;
  if (restart) blowWhistle("short");

  if (game.passes >= OLE) {
    sound.cheer(0.8);
    fans.celebrate(team, 1);
  } else if (kept || restart === "corner") {
    sound.cheer(restart ? 0.55 : 0.3);
  } else {
    sound.groan(); // a waste, or a steal
    if (!restart) sound.cheer(0.35);
  }
}

// What just happened, in a few words.
function describe({ team, restart, noGoal }: Ball) {
  if (noGoal) return `No goal! You can't score straight from a ${game.ball.restart}`;
  if (restart === "throw-in") return "Throw-in. You can't score straight from it";
  if (restart === "corner") return "Corner!";
  if (restart === "goal kick") return "Goal kick";
  return team === game.ball.team ? "Nice pass!" : rival && team !== COMPUTER ? "You win the ball!" : `${game.names[team]} wins the ball!`;
}

function showScore() {
  scoreboard.show(game.names, game.score);
  const line = (team: Team) => {
    const row = document.createElement("div");
    row.className = `team${team}`;
    const name = document.createElement("span");
    name.textContent = game.names[team];
    const goals = document.createElement("b");
    goals.textContent = String(game.score[team]);
    row.append(name, goals);
    return row;
  };
  scoreText.replaceChildren(line(1), line(2));
}

function updateGoal() {
  page.shots.material.opacity = 1 - progress([GOAL_SECONDS - 0.5, GOAL_SECONDS]);
  if (game.time < GOAL_SECONDS) return;
  page.shots.clear(); // a clean page for the next kick-off
  page.shots.material.opacity = 1;
  goalText.hidden = true;
  const winner = ([1, 2] as Team[]).find((team) => game.score[team] >= GOALS_TO_WIN);
  if (winner) showWinner(winner);
  else giveBall(game.ball, KICK_OFF);
}

// --- The end of the match ---
const result = document.querySelector<HTMLDivElement>("#result")!;

function showWinner(winner: Team) {
  goTo("won");
  resetButton.hidden = true;
  sound.setMood("won");
  sound.roar();
  sound.say(story!.end(winner, game.score));
  sing(winner);
  blowWhistle("end");
  fans.celebrate(winner, 8);
  sparks.throwPaper(attackingEnd(winner), winner);
  announceTurn(winner, "Full time");
  for (const team of [1, 2] as Team[]) teamPencils[team].rest();
  const title = result.querySelector("h2")!;
  title.textContent = !rival ? `${game.names[winner]} wins!` : isComputer(winner) ? `${COMPUTER_NAME} wins!` : "You win!";
  title.className = `team${winner}`;
  result.querySelector("p")!.textContent = `${game.score[winner]} to ${game.score[otherTeam(winner)]}`;
  result.hidden = false;
  result.querySelector("button")!.focus();
}

// Same players in the same places. Whoever lost kicks off, which game.ball already says.
document.querySelector("#rematch")!.addEventListener("click", () => {
  result.hidden = true;
  resetButton.hidden = help.button.hidden = false;
  game.score = { 1: 0, 2: 0 };
  showScore();
  startMatch(KICK_OFF);
});
document.querySelector("#new-game")!.addEventListener("click", startOver);

// --- Starting over: back to the menu, with the names still filled in ---
const SKIP_INTRO = "paper-football skip intro";
function startOver() {
  forgetMatch();
  sessionStorage.setItem(SKIP_INTRO, "yes");
  location.reload();
}
// While you read the help, the match stands still. Then the drawn hand shows it once more, for real.
help.onOpen = () => {
  game.grabbed = game.turning = null;
  held.clear();
  sound.heart = 0;
  sound.clap(false);
};
help.onClose = () => (coach.soon = true);
coach.onStuck = () => help.wave();
const resetButton = document.querySelector<HTMLButtonElement>("#reset")!;
const resetQuestion = document.querySelector<HTMLDialogElement>("#reset-question")!;
resetButton.addEventListener("click", () => {
  resetQuestion.showModal();
  resetButton.blur();
});
resetQuestion.querySelector("#start-over")!.addEventListener("click", startOver);
resetQuestion.querySelector("#keep-playing")!.addEventListener("click", () => resetQuestion.close());

// --- Sound: it can only start once somebody clicks or types ---
sound.prepare();
for (const event of ["pointerdown", "pointerup", "keydown"]) window.addEventListener(event, () => sound.wake());
const soundButton = document.querySelector<HTMLButtonElement>("#sound")!;
function showSound() {
  soundButton.classList.toggle("off", sound.muted);
  soundButton.setAttribute("aria-pressed", String(!sound.muted));
}
soundButton.addEventListener("click", () => {
  sound.toggle();
  showSound();
  soundButton.blur();
});
showSound();

// --- What happens on each screen, every frame ---
function updateMenu(dt: number) {
  if (!lessMotion.matches) practice.update(dt);
}

function updateOpening() {
  view.opened = easeInOut(progress(OPENING.camera));
  const opened = easeInOut(progress(OPENING.cover));
  notebook.open(opened);
  page.curl(opened);
  if (game.time > OPENING.fans && !fans.here) {
    fans.arrive();
    sound.cheer(0.7);
  }
  versus.hidden = game.time < OPENING.card[0] || game.time > OPENING.card[1];
}

// When the camera jumps, the old picture melts into the new one.
const lastPicture = document.querySelector<HTMLCanvasElement>("#last-picture")!;
view.beforeCut = () => {
  const { width, height } = renderer.domElement;
  renderer.render(scene, view.camera);
  lastPicture.width = width;
  lastPicture.height = height;
  lastPicture.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
  lastPicture.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: "ease-in-out", fill: "forwards" });
};

// --- Game loop ---
// dt = seconds since the last frame.
function update(dt: number) {
  if (help.open) {
    help.update(dt);
    sound.update(false);
    return;
  }
  if (game.freeze > 0 && !lessMotion.matches) {
    game.freeze -= dt;
    return;
  }
  game.time += dt;
  game.mouseRested += dt;
  pencil.update(dt);
  teamPencils[1].update(dt);
  teamPencils[2].update(dt);
  fingers[1].update(dt);
  fingers[2].update(dt);
  guide.update(dt);
  coach.update(dt);
  football.update(dt);
  ruler.update(dt);
  intro.update(dt);
  sparks.update(dt);
  setPieces.update(dt);
  sound.update(pencil.scribbling || teamPencils[1].scribbling || teamPencils[2].scribbling);
  if (game.screen === "menu") updateMenu(dt);
  else if (game.screen === "opening") updateOpening();
  else if (game.screen === "placing") updatePlacing(dt);
  else if (game.screen === "aiming") updateAiming(dt);
  else if (game.screen === "shooting") updateShooting(dt);
  else if (game.screen === "goal") updateGoal();

  view.update(dt);
  fans.update(dt, view.camera.position, sound.beats);
  scoreboard.fade(Boolean(scoreText.hidden), dt);
}

// --- Keep the picture matched to the window ---
function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);

  // The form is sized in page units too, so it always lines up with the label.
  const unit = view.resize(window.innerWidth, window.innerHeight);
  document.documentElement.style.setProperty("--unit", `${unit * COVER_SCALE * 1.026}px`);
}
window.addEventListener("resize", resize);
resize();

const saved = loadMatch();
if (saved) {
  await document.fonts.load('20px "Patrick Hand"'); // names are drawn on the page, so the font must be ready
  resume(saved);
} else if (lessMotion.matches || sessionStorage.getItem(SKIP_INTRO)) {
  intro.finish();
}
sessionStorage.removeItem(SKIP_INTRO);

// The first time something is drawn, the graphics card has to get ready for it, and the picture
// freezes. So draw everything once, before anything moves. Nobody sees it: the real picture is
// drawn over it straight away.
function warmUp() {
  const changed: [THREE.Object3D, boolean, boolean][] = [];
  scene.traverse((thing) => {
    changed.push([thing, thing.visible, thing.frustumCulled]);
    thing.visible = true;
    thing.frustumCulled = false;
  });
  renderer.render(scene, view.camera);
  for (const [thing, visible, culled] of changed) {
    thing.visible = visible;
    thing.frustumCulled = culled;
  }
}

let frames = 0;
let lastTime = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - lastTime) / 1000, 0.1); // cap it after a paused tab
  lastTime = now;

  update(dt);
  if (++frames === 2) warmUp(); // once there is something to look at
  renderer.render(scene, view.camera);
});
