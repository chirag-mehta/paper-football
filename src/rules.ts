// The rules of placing players. No drawing here, only decisions.
// Positions are in page units: (0, 0) is the centre spot, z = +5 is the bottom goal line.

export type Team = 1 | 2;
export type Player = { team: Team; x: number; z: number; keeper: boolean };

// --- The pitch ---
export const PITCH_WIDTH = 6.4;
export const PITCH_HEIGHT = 10;
export const CENTRE_RADIUS = 1;
export const BOX_WIDTH = 3.2; // the penalty boxes
export const BOX_DEPTH = 1.3;
export const GOAL_WIDTH = 1.6;

// --- Players ---
export const PLAYER_RADIUS = 0.2;
export const MIN_DISTANCE = 0.9; // between the middles of two players

// Player 1 starts, but the last two pairs flip so that player 1 also gets the last word.
export const ORDER: Team[] = [1, 2, 1, 2, 1, 2, 2, 1, 2, 1];

// Player 1 defends the bottom goal, player 2 the top.
export const KEEPERS: Player[] = [
  { team: 1, x: 0, z: PITCH_HEIGHT / 2 - 0.3, keeper: true },
  { team: 2, x: 0, z: -PITCH_HEIGHT / 2 + 0.3, keeper: true },
];

// Why can't a player stand here? Returns null when they can.
export function whyNot(x: number, z: number, players: Player[]): string | null {
  const r = PLAYER_RADIUS;
  if (Math.abs(x) > PITCH_WIDTH / 2 - r || Math.abs(z) > PITCH_HEIGHT / 2 - r) {
    return "Stay inside the pitch";
  }
  if (Math.hypot(x, z) < CENTRE_RADIUS + r) return "Keep the centre circle clear";

  // How far the player is outside the nearest penalty box, sideways and lengthways.
  const besideBox = Math.max(0, Math.abs(x) - BOX_WIDTH / 2);
  const beforeBox = Math.max(0, PITCH_HEIGHT / 2 - BOX_DEPTH - Math.abs(z));
  if (Math.hypot(besideBox, beforeBox) < r) return "Keep the penalty boxes clear";

  const tooClose = players.some((p) => Math.hypot(p.x - x, p.z - z) < MIN_DISTANCE);
  return tooClose ? "Too close to another player" : null;
}
