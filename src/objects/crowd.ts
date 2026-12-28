import * as THREE from "three";
import type { Team } from "../rules";
import { TEAM_COLORS } from "./guide";
import { PAGE_HEIGHT, PAGE_WIDTH } from "./paper";

// The fans: little paper cut-outs on every side of the page.
// It is a cup final, so the ground is split in half: each team's fans sit around the goal
// they defend. You always shoot at the other team's fans. Stewards in yellow keep them apart
// at the halfway line, where the cup is on show.

const ROWS = 3;
const GAP = 0.56; // between seats
const SIZE = 0.95; // how tall a fan is
const ENDS = { seats: Math.floor((PAGE_WIDTH + 0.8) / GAP), z: PAGE_HEIGHT / 2 + 0.75 };
const SIDES = { seats: Math.floor((PAGE_HEIGHT - 0.6) / GAP), x: PAGE_WIDTH / 2 + 0.8 };
const STANDS = [
  { side: "top", seats: ENDS.seats, x: 0, y: 0, z: -ENDS.z, turn: 0 },
  { side: "bottom", seats: ENDS.seats, x: 0, y: 0, z: ENDS.z, turn: Math.PI },
  { side: "left", seats: SIDES.seats, x: -SIDES.x, y: 0.12, z: 0, turn: Math.PI / 2 }, // on the open cover
  { side: "right", seats: SIDES.seats, x: SIDES.x, y: 0, z: 0, turn: -Math.PI / 2 },
] as const;
const NO_MANS_LAND = 1; // on both sides of the halfway line, with only stewards in it
const WAVE = { laps: 2, seconds: 4.2, width: 0.09 }; // the Mexican wave: seconds are for one lap

const SKINS = ["#f0c9a4", "#c98d66", "#8d5a3b", "#e2ad82"];
const HAIR = ["#3b2a20", "#1f1b1c", "#a5672f", "#5b3a26"];
const STEWARD = "#f2c21b";
const LOOKS = 6;
const POSES = ["calm", "wild", "scarf"] as const;
type Pose = (typeof POSES)[number];

// Every drawing sits on one big sheet, so a whole stand can be drawn in one go.
const DRAWN = { width: 200, height: 260 }; // pixels
const SHEET = { columns: LOOKS * 2, rows: 7 };

type Fan = {
  team: Team;
  extra: "steward" | "cup" | null; // not everyone is a fan
  look: number;
  home: THREE.Vector3;
  around: number; // how far round the ground they sit, from 0 to 1
  beat: number; // nobody moves at exactly the same time
  loudness: number; // the quietest ones don't sing along
};

// Draw one person with a white cut-out edge. Seen from behind, they have no face.
function drawFan(ctx: CanvasRenderingContext2D, shirt: string, look: number, pose: Pose, behind: boolean) {
  const wild = pose !== "calm";
  ctx.lineCap = ctx.lineJoin = "round";
  const skin = SKINS[look % SKINS.length];

  const body = new Path2D();
  body.roundRect(58, 138, 84, 160, 30);
  const arms = new Path2D(
    pose === "scarf" ? "M70 160 Q26 120 22 52 M130 160 Q174 120 178 52" : wild ? "M70 160 Q36 120 34 62 M130 160 Q164 120 166 62" : "M68 162 Q48 200 62 240 M132 162 Q152 200 138 240",
  );
  const hands = pose === "scarf" ? [[22, 44], [178, 44]] : wild ? [[34, 54], [166, 54]] : [];
  const head = new Path2D();
  head.arc(100, 96, 37, 0, Math.PI * 2);

  const paint = (edge: number) => {
    const fill = (shape: Path2D, color: string) => {
      ctx.fillStyle = ctx.strokeStyle = edge ? "#fffaf0" : color;
      ctx.fill(shape);
      if (edge) {
        ctx.lineWidth = edge;
        ctx.stroke(shape);
      }
    };
    fill(body, shirt);
    ctx.strokeStyle = edge ? "#fffaf0" : shirt;
    ctx.lineWidth = 25 + edge;
    ctx.stroke(arms);
    for (const [x, y] of hands) {
      const hand = new Path2D();
      hand.arc(x, y, 14, 0, Math.PI * 2);
      fill(hand, skin);
    }
    fill(head, skin);
  };
  paint(18);
  paint(0);

  // A striped scarf
  ctx.lineWidth = 17;
  ctx.strokeStyle = "#fffaf0";
  ctx.beginPath();
  ctx.moveTo(70, 138);
  ctx.quadraticCurveTo(100, 154, 130, 138);
  ctx.stroke();
  ctx.setLineDash([9, 13]);
  ctx.lineCap = "butt";
  ctx.strokeStyle = shirt;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineCap = "round";

  // Or the scarf held up high, for singing
  if (pose === "scarf") {
    ctx.lineCap = "butt";
    for (const [width, color, dash] of [[42, "#fffaf0", []], [30, shirt, []], [30, "#fffaf0", [14, 22]]] as const) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.setLineDash([...dash]);
      ctx.beginPath();
      ctx.moveTo(10, 32);
      ctx.quadraticCurveTo(100, 46, 190, 32);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Hair, or a woolly hat
  const hat = look % 3 === 0;
  ctx.fillStyle = hat ? shirt : HAIR[look % HAIR.length];
  ctx.beginPath();
  ctx.arc(100, behind ? 94 : 90, 38, behind ? 0 : Math.PI * 1.02, behind ? Math.PI * 2 : Math.PI * 1.98);
  ctx.fill();
  if (hat) {
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(100, 48, 11, 0, Math.PI * 2);
    ctx.fill();
  }

  if (behind) return;

  // The face
  ctx.fillStyle = ctx.strokeStyle = "#2f2b30";
  ctx.lineWidth = 5;
  for (const x of [87, 113]) {
    ctx.beginPath();
    ctx.arc(x, 99, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  if (wild) ctx.ellipse(100, 116, 10, 9, 0, 0, Math.PI * 2);
  else ctx.arc(100, 108, 9, 0.2 * Math.PI, 0.8 * Math.PI);
  if (wild) ctx.fill();
  else ctx.stroke();
}

// The cup, with ribbons. They are white until somebody wins it.
function drawCup(ctx: CanvasRenderingContext2D, ribbon: string) {
  ctx.lineCap = ctx.lineJoin = "round";
  const cup = new Path2D(
    "M52 58 H148 C148 128 128 160 108 168 V198 H134 V222 H66 V198 H92 V168 C72 160 52 128 52 58 Z",
  );
  const handles = new Path2D("M54 74 C8 66 14 130 68 134 M146 74 C192 66 186 130 132 134");
  for (const [edge, gold] of [[20, "#fffaf0"], [0, "#e9b32c"]] as const) {
    ctx.strokeStyle = ctx.fillStyle = gold;
    ctx.lineWidth = 13 + edge;
    ctx.stroke(handles);
    ctx.lineWidth = Math.max(edge, 1);
    ctx.stroke(cup);
    ctx.fill(cup);
  }
  ctx.fillStyle = "#f8d873"; // light on one side
  ctx.fill(new Path2D("M66 66 H82 C82 116 90 138 98 152 C78 140 66 110 66 66 Z"));
  ctx.fillStyle = "#4a3a2a";
  ctx.fillRect(56, 222, 88, 30);
  ctx.strokeStyle = "#8a8078";
  ctx.lineWidth = 15;
  const ribbons = new Path2D("M60 100 C50 140 62 160 48 196 M140 100 C150 140 138 160 152 196");
  ctx.stroke(ribbons);
  ctx.strokeStyle = ribbon;
  ctx.lineWidth = 11;
  ctx.stroke(ribbons);
}

function drawSheet() {
  const canvas = document.createElement("canvas");
  canvas.width = DRAWN.width * SHEET.columns;
  canvas.height = DRAWN.height * SHEET.rows;
  const ctx = canvas.getContext("2d")!;
  const at = (column: number, row: number, draw: () => void) => {
    ctx.save();
    ctx.translate(column * DRAWN.width, row * DRAWN.height);
    ctx.beginPath();
    ctx.rect(0, 0, DRAWN.width, DRAWN.height);
    ctx.clip();
    draw();
    ctx.restore();
  };
  for (const behind of [false, true]) {
    POSES.forEach((pose, i) => {
      const row = i + (behind ? POSES.length : 0);
      for (const team of [1, 2] as Team[]) {
        for (let look = 0; look < LOOKS; look++) {
          at(look + (team - 1) * LOOKS, row, () => drawFan(ctx, TEAM_COLORS[team], look, pose, behind));
        }
      }
    });
    at(Number(behind), 6, () => drawFan(ctx, STEWARD, 1, "calm", behind));
  }
  for (const team of [1, 2] as Team[]) at(1 + team, 6, () => drawCup(ctx, TEAM_COLORS[team]));
  at(4, 6, () => drawCup(ctx, "#fffaf0"));
  const sheet = new THREE.CanvasTexture(canvas);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.anisotropy = 4;
  return sheet;
}

// Teach a material to show one drawing from the sheet for each fan.
function pickFromSheet(material: THREE.Material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec2 cell;\n${shader.vertexShader}`.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      vMapUv = vec2((uv.x + cell.x) / ${SHEET.columns}.0, 1.0 - (cell.y + 1.0 - uv.y) / ${SHEET.rows}.0);`,
    );
  };
  return material;
}

// A bedsheet with something painted on it, hung along the front of the stand.
class Banner {
  readonly mesh: THREE.Mesh;
  private ctx = document.createElement("canvas").getContext("2d")!;
  private texture: THREE.CanvasTexture;
  private words = "";

  constructor(private color: string) {
    this.ctx.canvas.width = 1200;
    this.ctx.canvas.height = 200;
    this.texture = new THREE.CanvasTexture(this.ctx.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 0.8, 24, 1),
      new THREE.MeshLambertMaterial({ map: this.texture }), // only seen from the front
    );
    this.mesh.position.set(0, 0.5, 0.2);
  }

  say(words: string) {
    if (words === this.words) return;
    this.words = words;
    const { ctx } = this;
    ctx.fillStyle = "#fffaf0";
    ctx.fillRect(0, 0, 1200, 200);
    ctx.fillStyle = this.color;
    for (const y of [0, 184]) ctx.fillRect(0, y, 1200, 16);
    ctx.font = '150px "Patrick Hand"';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(words, 600, 106, 1120);
    this.texture.needsUpdate = true;
  }

  flutter(time: number) {
    const { position } = this.mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      position.setZ(i, Math.sin(position.getX(i) * 1.7 + time * 3) * 0.03);
    }
    position.needsUpdate = true;
  }
}

class Stand {
  readonly group = new THREE.Group(); // where it is
  private hinge = new THREE.Group(); // folds it up and down
  readonly fans: Fan[] = [];
  readonly banner: Banner | null = null;
  private people: THREE.InstancedMesh;
  private cells: THREE.InstancedBufferAttribute;
  private up = 0; // 0 = folded flat, 1 = standing

  constructor(
    readonly place: (typeof STANDS)[number],
    material: THREE.Material,
    shadow: THREE.Material,
    private delay: number,
  ) {
    const { seats, side, turn } = place;
    this.group.position.set(place.x, place.y, place.z);
    this.group.rotation.y = turn;
    this.group.visible = false;
    this.group.add(this.hinge);

    const sit = (across: number, row: number, extra: Fan["extra"] = null) => {
      const home = new THREE.Vector3(
        across + (Math.random() - 0.5) * 0.1, 0.35 + row * 0.42 + Math.random() * 0.06, -row * 0.45,
      );
      const seat = home.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(this.group.position);
      this.fans.push({
        team: seat.z > 0 ? 1 : 2, extra, home, look: Math.floor(Math.random() * LOOKS),
        around: Math.atan2(seat.z, seat.x) / (Math.PI * 2) + 0.5,
        beat: Math.random() * Math.PI * 2, loudness: Math.random(),
      });
    };
    const isEnd = side === "top" || side === "bottom";
    for (let row = 0; row < ROWS; row++) {
      for (let seat = 0; seat < seats; seat++) {
        const across = (seat - (seats - 1) / 2 + (row % 2) * 0.5) * GAP;
        if (isEnd || Math.abs(across) > NO_MANS_LAND) sit(across, row);
      }
    }
    if (!isEnd) for (const across of [-0.5, 0.5]) sit(across, 0, "steward");
    if (side === "right") sit(0, 1, "cup");

    const shape = new THREE.PlaneGeometry((SIZE * DRAWN.width) / DRAWN.height, SIZE);
    shape.translate(0, SIZE / 2, 0);
    this.cells = new THREE.InstancedBufferAttribute(new Float32Array(this.fans.length * 2), 2);
    shape.setAttribute("cell", this.cells);
    this.people = new THREE.InstancedMesh(shape, material, this.fans.length);
    this.people.customDepthMaterial = shadow;
    this.people.castShadow = true;
    this.people.frustumCulled = false;
    this.hinge.add(this.people);
    if (isEnd) {
      this.banner = new Banner(TEAM_COLORS[this.fans[0].team]);
      this.hinge.add(this.banner.mesh);
    }
  }

  // Pop up like a page in a pop-up book, one stand after another.
  open(dt: number, instantly: boolean) {
    this.delay -= dt;
    if (this.delay < 0) this.up = instantly ? 1 : Math.min(this.up + dt / 0.55, 1);
    this.group.visible = this.up > 0;
    const t = this.up - 1;
    this.hinge.rotation.x = (2.7 * t ** 3 + 1.7 * t ** 2) * (Math.PI / 2); // goes a little too far, then settles
  }

  // Turn everyone partly towards the camera, so paper people never disappear edge-on.
  draw(eye: THREE.Vector3, champion: Team | null, move: (fan: Fan) => { lift: number; tilt: number; pose: Pose }) {
    const local = this.group.worldToLocal(eye.clone());
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    this.fans.forEach((fan, i) => {
      const { home, team, look, extra } = fan;
      const { lift, tilt, pose } = move(fan);
      const angle = Math.atan2(local.x - home.x, local.z - home.z);
      const behind = Math.abs(angle) > 1.75;
      const towards = behind ? angle - Math.sign(angle) * Math.PI : angle;
      turn.setFromEuler(new THREE.Euler(0, THREE.MathUtils.clamp(towards, -1.1, 1.1), tilt, "YXZ"));
      matrix.compose(
        new THREE.Vector3(home.x, home.y + lift, home.z), turn, new THREE.Vector3(1, 1, 1),
      );
      this.people.setMatrixAt(i, matrix);
      if (extra === "cup") this.cells.setXY(i, champion ? 1 + champion : 4, 6);
      else if (extra) this.cells.setXY(i, Number(behind), 6);
      else this.cells.setXY(i, look + (team - 1) * LOOKS, POSES.indexOf(pose) + (behind ? POSES.length : 0));
    });
    this.people.instanceMatrix.needsUpdate = true;
    this.cells.needsUpdate = true;
  }
}

export class Fans {
  readonly group = new THREE.Group();
  still = false; // for people who prefer less motion
  tension = 0; // 0 to 1, while somebody is about to kick
  singing: Team | null = null; // whose fans are singing
  private here = false;
  private time = 0;
  private joy: Record<Team, number> = { 1: 0, 2: 0 }; // seconds of celebrating left
  private champion: Team | null = null;
  private waving = 100; // seconds since the Mexican wave set off
  private stands: Stand[];

  constructor() {
    const map = drawSheet();
    const material = pickFromSheet(new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide }));
    const shadow = pickFromSheet(
      new THREE.MeshDepthMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, depthPacking: THREE.RGBADepthPacking }),
    );
    this.stands = STANDS.map((place, i) => new Stand(place, material, shadow, i * 0.18));
    for (const stand of this.stands) this.group.add(stand.group);
  }

  // Kick-off: the stands pop up.
  arrive() {
    this.here = true;
  }

  celebrate(team: Team, seconds: number) {
    this.joy[team] = seconds;
  }

  // The Mexican wave, all the way round the ground.
  wave() {
    if (!this.still) this.waving = 0;
  }

  // What the banners say depends on how the match is going. Some fans go home if it goes badly.
  follow(names: Record<Team, string>, score: Record<Team, number>, toWin: number) {
    this.champion = ([1, 2] as Team[]).find((team) => score[team] >= toWin) ?? null;
    for (const stand of this.stands) {
      const { team } = stand.fans[0];
      const lead = score[team] - score[team === 1 ? 2 : 1];
      const name = names[team].toUpperCase();
      const words =
        score[team] >= toWin ? `${name}, CHAMPIONS!`
        : score[team] === toWin - 1 ? "ONE MORE GOAL!"
        : lead <= -3 ? `ALWAYS WITH YOU, ${name}!`
        : lead < 0 ? `WE BELIEVE, ${name}!`
        : lead >= 2 ? `BRILLIANT, ${name}!`
        : `COME ON ${name}!`;
      stand.banner?.say(words);
    }
  }

  // beats: how many beats of music have been played, so that everyone jumps in time.
  update(dt: number, eye: THREE.Vector3, beats: number) {
    if (!this.here) return;
    this.time += dt;
    this.waving += dt;
    for (const team of [1, 2] as Team[]) this.joy[team] = Math.max(this.joy[team] - dt, 0);
    const lap = this.waving / WAVE.seconds;

    for (const stand of this.stands) {
      stand.open(dt, this.still);
      if (!stand.group.visible) continue;
      if (!this.still) stand.banner?.flutter(this.time);
      stand.draw(eye, this.champion, (fan) => {
        const { team, beat, around, loudness, extra } = fan;
        if (extra) return { lift: 0, tilt: 0, pose: "calm" };

        const joy = Math.min(this.joy[team], 1);
        const sad = !joy && this.joy[team === 1 ? 2 : 1] > 0.6;
        const nervous = this.tension > 0.55 + 0.4 * Math.sin(beat);
        const singer = this.singing === team && !sad && loudness > 0.25;

        // The wave: each fan is up for a moment as it passes
        const since = (lap - around + 1) % 1;
        const wave = lap > around && lap < WAVE.laps + around && since < WAVE.width
          ? Math.sin((since / WAVE.width) * Math.PI) : 0;

        const pose: Pose =
          joy > 0.2 || wave > 0.3 || (!sad && nervous) ? "wild" : singer && beat < 2.6 ? "scarf" : "calm";
        if (this.still) return { lift: 0, tilt: 0, pose };

        const energy = sad ? 0 : Math.max(joy, this.tension * 0.45);
        const own = Math.abs(Math.sin(this.time * (1 + energy * 4.5) + beat)) * (0.02 + energy * 0.36);
        const together = singer ? Math.abs(Math.sin((beats + beat * 0.015) * Math.PI)) * 0.15 * (1 - energy) : 0;
        const sway = singer ? Math.sin(beats * Math.PI * 0.5) * 0.1 * (1 - energy) : 0;
        return {
          lift: own + together + wave * 0.4 - (sad ? 0.12 : 0),
          tilt: sway + Math.sin(this.time * (1.3 + energy * 5) + beat) * (0.03 + energy * 0.1),
          pose,
        };
      });
    }
  }
}
