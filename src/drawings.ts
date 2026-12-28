import {
  BOX_DEPTH, BOX_WIDTH, CENTRE_RADIUS, GOAL_WIDTH, PITCH_HEIGHT, PITCH_WIDTH, type Player,
} from "./rules";

// Everything the pencil knows how to draw, written as SVG paths.
// M = lift and move, L = straight line, C = curve, A = arc. x goes right, y goes down.

const circle = (x: number, y: number, r: number) =>
  `M${x} ${y - r} A${r} ${r} 0 1 1 ${x - 0.01} ${y - r}`;
const cross = (x: number, y: number, r = 0.16) =>
  `M${x - r} ${y - r} L${x + r} ${y + r} M${x + r} ${y - r} L${x - r} ${y + r}`;
const box = (x: number, y: number, w: number, h: number) =>
  `M${x} ${y} L${x + w} ${y} L${x + w} ${y + h} L${x} ${y + h} L${x} ${y}`;

// --- Handwriting: [path, width], letters sit on y = 0 ---
const LETTERS: Record<string, [string, number]> = {
  P: ["M2 0 L2 -20 M2 -19 C14 -23 17 -8 2 -8.5", 14],
  F: ["M2 0 L2 -20 M2 -20 L13 -20.6 M2 -11 L10.5 -11.6", 13],
  a: ["M9.5 -8.5 C6 -11.5 1 -9.5 1 -4.5 C1 1.2 8 1 9.5 -6 L9.5 -9 L9.5 -2 C9.5 0 11 0.3 12 -0.8", 13],
  b: ["M2 -20 L2 0 M2 -5 C4 -11 11 -11 11 -5 C11 1.2 4 1.2 2 -3", 13],
  e: ["M1.5 -5 L9.5 -5.6 C9.5 -11.5 1 -11.5 1 -4.5 C1 1.2 7.5 1 10 -2", 11.5],
  l: ["M2.5 -20 L2.5 -3 C2.5 0 4 0.3 5.5 -0.8", 7],
  o: ["M6 -9.8 C-0.5 -9.8 -0.5 0.2 5.8 0.2 C12 0.2 12 -9.8 5.5 -9.8", 12.5],
  p: ["M2 -9.5 L2 8 M2 -6 C4 -11 11 -11 11 -5 C11 1.2 4 1.2 2 -3", 13],
  r: ["M2 -9.5 L2 0 M2 -5.5 C3.5 -9.5 6.5 -10.5 8.5 -9", 9.5],
  t: ["M4.5 -16 L4.5 -3 C4.5 0.5 7 0.5 8.5 -1 M1 -10 L8.5 -10.4", 10],
};

export const letter = (character: string) => LETTERS[character][0];
export const letterWidth = (character: string) => LETTERS[character][1];
export const wordWidth = (word: string) =>
  [...word].reduce((sum, character) => sum + letterWidth(character), 0);

// --- The pitch and its goals ---
const w = PITCH_WIDTH / 2;
const h = PITCH_HEIGHT / 2;
const boxX = BOX_WIDTH / 2;
const boxZ = h - BOX_DEPTH;

// A goal seen from above. The frame is wide at the goal line, and the net pulls in behind it.
// x and z are the middle of the goal line, and back is the way the net goes: up, down, left or right.
export type Goal = { frame: string; net: string; posts: string };
export function drawGoal(x: number, z: number, width: number, depth: number, back: "up" | "down" | "left" | "right"): Goal {
  const away = back === "up" || back === "left" ? -1 : 1;
  const flat = back === "up" || back === "down";
  // across: from -1 (one post) to 1 (the other). behind: from 0 (goal line) to 1 (back of the net).
  const at = (across: number, behind: number) => {
    const along = (across * width * (1 - 0.14 * behind)) / 2;
    const deep = behind * depth * away;
    const spot = flat ? [x + along, z + deep] : [x + deep, z + along];
    return spot.map((n) => n.toFixed(3)).join(" ");
  };

  // The net is one long zigzag, row after row. Each row mirrors the last, which makes diamonds.
  const rows = 4;
  const steps = 2 * Math.round((width / depth) * rows * 0.4);
  let net = `M${at(-1, 0)}`;
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i <= steps; i++) {
      const across = (row % 2 === 0 ? 1 : -1) * ((2 * i) / steps - 1);
      net += ` L${at(across, (row + ((i + row) % 2)) / rows)}`;
    }
  }
  return {
    frame: `M${at(-1, 0)} L${at(-1, 1)} L${at(1, 1)} L${at(1, 0)}`,
    net,
    posts: [-1, 1].map((post) => `M${at(post, -0.06)} L${at(post, 0.1)}`).join(" "),
  };
}
export const GOALS = [
  drawGoal(0, -h, GOAL_WIDTH, 0.72, "up"),
  drawGoal(0, h, GOAL_WIDTH, 0.72, "down"),
];

export const PITCH =
  box(-w, -h, PITCH_WIDTH, PITCH_HEIGHT) +
  `M${-w} 0 L${w} 0` + circle(0, 0, CENTRE_RADIUS) +
  `M${-boxX} ${-h} L${-boxX} ${-boxZ} L${boxX} ${-boxZ} L${boxX} ${-h}` +
  `M${-boxX} ${h} L${-boxX} ${boxZ} L${boxX} ${boxZ} L${boxX} ${h}`;

// --- Players: team 1 is a circle, team 2 is a cross. Drawn twice to look scribbled. ---
// sideways: for a keeper whose goal is on the left or the right.
export function playerMark(player: Player, sideways = false) {
  const mark =
    player.team === 1
      ? circle(0, 0, 0.19) + circle(0.015, 0.01, 0.17)
      : cross(0, 0, 0.18) + cross(0.02, 0.01, 0.17);
  // Keepers stretch out two stick arms, with fingers.
  const arms =
    "M-0.21 0 L-0.46 -0.03 M-0.46 -0.03 L-0.55 -0.12 M-0.46 -0.03 L-0.56 -0.02 M-0.46 -0.03 L-0.54 0.08 " +
    "M0.21 0 L0.46 -0.03 M0.46 -0.03 L0.55 -0.12 M0.46 -0.03 L0.56 -0.02 M0.46 -0.03 L0.54 0.08";
  if (!player.keeper) return mark;
  return mark + (sideways ? arms.replace(/(-?[\d.]+) (-?[\d.]+)/g, "$2 $1") : arms); // swap x and z
}
