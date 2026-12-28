import * as THREE from "three";
import type { Team } from "../rules";
import { TEAM_COLORS } from "./guide";

// The fans: little paper cut-outs behind each goal. The stand pops up like a page in a
// pop-up book when the goal in front of it is under attack.

const ROWS = 3;
const SEATS = 17;
const SIZE = 0.95; // how tall a fan is
const FIRST_ROW = 6.75; // distance from the middle of the pitch
const DRAWN = { width: 200, height: 260 }; // pixels
const SKINS = ["#f0c9a4", "#c98d66", "#8d5a3b", "#e2ad82"];
const HAIR = ["#3b2a20", "#1f1b1c", "#a5672f", "#5b3a26"];

type Fan = {
  mesh: THREE.Mesh;
  team: Team;
  calm: THREE.Material;
  wild: THREE.Material;
  home: THREE.Vector3;
  beat: number; // nobody jumps at exactly the same time
};

// Draw one fan, arms down or arms up, with a white cut-out edge.
function drawFan(team: Team, look: number, wild: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = DRAWN.width;
  canvas.height = DRAWN.height;
  const ctx = canvas.getContext("2d")!;
  ctx.lineCap = ctx.lineJoin = "round";
  const skin = SKINS[look % SKINS.length];

  const body = new Path2D();
  body.roundRect(58, 138, 84, 160, 30);
  const arms = new Path2D(
    wild ? "M70 160 Q36 120 34 62 M130 160 Q164 120 166 62" : "M68 162 Q48 200 62 240 M132 162 Q152 200 138 240",
  );
  const hands = wild ? [[34, 54], [166, 54]] : [];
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
    fill(body, TEAM_COLORS[team]);
    ctx.strokeStyle = edge ? "#fffaf0" : TEAM_COLORS[team];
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
  ctx.strokeStyle = TEAM_COLORS[team];
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineCap = "round";

  // Hair, or a woolly hat
  const hat = look % 3 === 0;
  ctx.fillStyle = hat ? TEAM_COLORS[team] : HAIR[look % HAIR.length];
  ctx.beginPath();
  ctx.arc(100, 90, 38, Math.PI * 1.02, Math.PI * 1.98);
  ctx.fill();
  if (hat) {
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.arc(100, 48, 11, 0, Math.PI * 2);
    ctx.fill();
  }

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

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
}

class Stand {
  readonly group = new THREE.Group();
  private up = 0; // 0 = folded flat, 1 = standing
  wanted = false;

  constructor(readonly end: number, readonly fans: Fan[]) {
    this.group.position.z = end * FIRST_ROW;
    this.group.visible = false;
    for (const fan of fans) this.group.add(fan.mesh);
  }

  update(dt: number, instantly: boolean) {
    this.up = THREE.MathUtils.clamp(this.up + (this.wanted ? dt / 0.55 : -dt / 0.3), 0, 1);
    if (instantly) this.up = Number(this.wanted);
    this.group.visible = this.up > 0;
    const t = this.up - 1;
    const springy = 1 + 2.7 * t ** 3 + 1.7 * t ** 2; // goes a little too far, then settles
    this.group.rotation.x = this.end * (1 - springy) * (Math.PI / 2);
  }
}

export class Fans {
  readonly group = new THREE.Group();
  still = false; // for people who prefer less motion
  tension = 0; // 0 to 1, while somebody is about to kick
  private time = 0;
  private joy: Record<Team, number> = { 1: 0, 2: 0 }; // seconds of celebrating left
  private stands: Stand[];

  constructor() {
    const looks = 6;
    const clothes = ([1, 2] as Team[]).map((team) =>
      Array.from({ length: looks }, (_, look) => ({
        calm: drawFan(team, look, false),
        wild: drawFan(team, look, true),
      })),
    );
    const shape = new THREE.PlaneGeometry((SIZE * DRAWN.width) / DRAWN.height, SIZE);
    shape.translate(0, SIZE / 2, 0);

    this.stands = [-1, 1].map((end) => {
      const fans: Fan[] = [];
      for (let row = 0; row < ROWS; row++) {
        for (let seat = 0; seat < SEATS; seat++) {
          const across = seat - (SEATS - 1) / 2 + (row % 2) * 0.5;
          const team: Team = across * -end > 0 ? 2 : 1; // blue always on the left as you attack
          const { calm, wild } = clothes[team - 1][Math.floor(Math.random() * looks)];
          const mesh = new THREE.Mesh(shape, calm);
          mesh.castShadow = true;
          const home = new THREE.Vector3(
            across * 0.56 + (Math.random() - 0.5) * 0.1,
            row * 0.4 + Math.random() * 0.06,
            end * row * 0.45,
          );
          if (end > 0) mesh.rotation.y = Math.PI; // face the pitch
          mesh.position.copy(home);
          fans.push({ mesh, team, calm, wild, home, beat: Math.random() * Math.PI * 2 });
        }
      }
      const stand = new Stand(end, fans);
      this.group.add(stand.group);
      return stand;
    });
  }

  // Which goal is being attacked: negative for the top, positive for the bottom, 0 for no crowd.
  watch(end: number) {
    for (const stand of this.stands) stand.wanted = stand.end === Math.sign(end);
  }

  celebrate(team: Team, seconds: number) {
    this.joy[team] = seconds;
  }

  update(dt: number) {
    this.time += dt;
    for (const team of [1, 2] as Team[]) this.joy[team] = Math.max(this.joy[team] - dt, 0);
    for (const stand of this.stands) {
      stand.update(dt, this.still);
      if (!stand.group.visible) continue;
      for (const { mesh, team, calm, wild, home, beat } of stand.fans) {
        const joy = Math.min(this.joy[team], 1);
        const sad = !joy && this.joy[team === 1 ? 2 : 1] > 0;
        const energy = sad ? 0 : Math.max(joy, this.tension * 0.45);
        mesh.material = joy > 0.2 || (!sad && this.tension > 0.55 + 0.4 * Math.sin(beat)) ? wild : calm;
        if (this.still) continue;
        const speed = 2 + energy * 9;
        const hop = Math.abs(Math.sin(this.time * speed * 0.5 + beat));
        mesh.position.y = home.y + hop * (0.02 + energy * 0.36) - (sad ? 0.12 : 0);
        mesh.rotation.z = Math.sin(this.time * (1.3 + energy * 5) + beat) * (0.04 + energy * 0.1);
      }
    }
  }
}
