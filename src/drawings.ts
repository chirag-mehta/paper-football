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

// --- Doodles for the notebook cover, each about 2 wide and 3 tall ---
type Doodle = { lines: string; dashed?: string };

export const DOODLES: Doodle[] = [
  // A clever pass
  {
    lines:
      circle(-0.75, 1, 0.17) + cross(-0.2, 0.1) + cross(0.75, 0.45) + cross(0.2, -0.75) +
      "M0.62 -1 L0.85 -1.2 L0.92 -0.88",
    dashed: "M-0.6 0.8 C-0.9 -0.6 0.4 0.9 0.85 -1.1",
  },
  // A goal
  {
    lines:
      "M-1 0.4 L-1 -0.8 L1 -0.8 L1 0.4 " +
      "M-0.6 -0.8 L-0.6 0.3 M-0.2 -0.8 L-0.2 0.3 M0.2 -0.8 L0.2 0.3 M0.6 -0.8 L0.6 0.3 " +
      "M-1 -0.4 L1 -0.4 M-1 0 L1 0" + circle(0.3, 1, 0.2),
    dashed: "M0.25 0.75 C0.1 0.4 -0.3 0.2 -0.6 -0.4",
  },
  // A big kick
  {
    lines:
      circle(-0.3, -0.95, 0.24) +
      "M-0.3 -0.7 L-0.4 0.1 M-0.35 -0.45 L-0.9 -0.2 M-0.35 -0.45 L0.2 -0.6 " +
      "M-0.4 0.1 L-0.75 1 M-0.4 0.1 L0.1 0.4 L0.45 0.2" + circle(0.85, -0.05, 0.17) +
      "M0.95 0.3 L1.1 0.5 M0.7 0.35 L0.7 0.6",
  },
  // The cup
  {
    lines:
      "M-0.55 -0.9 L0.55 -0.9 C0.55 0 0.3 0.3 0 0.3 C-0.3 0.3 -0.55 0 -0.55 -0.9 " +
      "M-0.55 -0.7 C-1.1 -0.8 -1 -0.1 -0.42 -0.1 M0.55 -0.7 C1.1 -0.8 1 -0.1 0.42 -0.1 " +
      "M0 0.3 L0 0.75 M-0.4 0.75 L0.4 0.75 L0.5 1.05 L-0.5 1.05 L-0.4 0.75 " +
      "M0 -0.72 L0.09 -0.48 L0.32 -0.48 L0.14 -0.32 L0.2 -0.08 L0 -0.22 L-0.2 -0.08 L-0.14 -0.32 L-0.32 -0.48 L-0.09 -0.48 L0 -0.72",
  },
  // A football
  {
    lines:
      circle(0, 0, 0.9) +
      "M0 -0.35 L0.33 -0.1 L0.2 0.28 L-0.2 0.28 L-0.33 -0.1 L0 -0.35 " +
      "M0 -0.35 L0 -0.88 M0.33 -0.1 L0.85 -0.27 M0.2 0.28 L0.53 0.72 M-0.2 0.28 L-0.53 0.72 M-0.33 -0.1 L-0.85 -0.27",
  },
];

// --- The pitch, with a goal at the top and the bottom ---
const w = PITCH_WIDTH / 2;
const h = PITCH_HEIGHT / 2;
const boxX = BOX_WIDTH / 2;
const boxZ = h - BOX_DEPTH;
const goal = GOAL_WIDTH / 2;

export const PITCH =
  box(-w, -h, PITCH_WIDTH, PITCH_HEIGHT) +
  `M${-w} 0 L${w} 0` + circle(0, 0, CENTRE_RADIUS) +
  `M${-boxX} ${-h} L${-boxX} ${-boxZ} L${boxX} ${-boxZ} L${boxX} ${-h}` +
  `M${-goal} ${-h} L${-goal} ${-h - 0.5} L${goal} ${-h - 0.5} L${goal} ${-h}` +
  `M${-boxX} ${h} L${-boxX} ${boxZ} L${boxX} ${boxZ} L${boxX} ${h}` +
  `M${-goal} ${h} L${-goal} ${h + 0.5} L${goal} ${h + 0.5} L${goal} ${h}`;

// --- Players: team 1 is a circle, team 2 is a cross. Drawn twice to look scribbled. ---
export function playerMark(player: Player) {
  const mark =
    player.team === 1
      ? circle(0, 0, 0.19) + circle(0.015, 0.01, 0.17)
      : cross(0, 0, 0.18) + cross(0.02, 0.01, 0.17);
  // Keepers stretch out two stick arms, with fingers.
  const arms =
    "M-0.21 0 L-0.46 -0.03 M-0.46 -0.03 L-0.55 -0.12 M-0.46 -0.03 L-0.56 -0.02 M-0.46 -0.03 L-0.54 0.08 " +
    "M0.21 0 L0.46 -0.03 M0.46 -0.03 L0.55 -0.12 M0.46 -0.03 L0.56 -0.02 M0.46 -0.03 L0.54 0.08";
  return player.keeper ? mark + arms : mark;
}
