// The rules of the game. No drawing here, only decisions.
// Positions are in page units: (0, 0) is the centre spot, z = +5 is the bottom goal line.

export type Team = 1 | 2;
export type Player = { team: Team; x: number; z: number; keeper: boolean };

// --- The pitch ---
export const PITCH_WIDTH = 6.4;
export const PITCH_HEIGHT = 10;
export const CENTRE_RADIUS = 1;
export const BOX_WIDTH = 3.2; // the penalty boxes
export const BOX_DEPTH = 1.3;
export const GOAL_WIDTH = 2.2;

// --- Players ---
export const PLAYER_RADIUS = 0.2;
export const KEEPER_REACH = 0.56; // from the middle of a keeper to the end of a stick hand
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

// --- Shooting ---
export const FIRST_KICK: Team = 1;
export const otherTeam = (team: Team): Team => (team === 1 ? 2 : 1);

type Point = { x: number; z: number };
export type Shot = {
  end: Point; // where the pencil line stops
  result:
    | { kind: "player"; player: Player } // whoever it hits has the ball, on either team
    | { kind: "goal"; scorer: Team }
    | { kind: "out" };
};

// Follow a straight line until it hits something. direction must have length 1.
export function shoot(from: Point, direction: Point, players: Player[], shooter: Player | null): Shot {
  // Where does the line leave the pitch?
  const toSide = direction.x === 0 ? Infinity : (Math.sign(direction.x) * PITCH_WIDTH / 2 - from.x) / direction.x;
  const toEnd = direction.z === 0 ? Infinity : (Math.sign(direction.z) * PITCH_HEIGHT / 2 - from.z) / direction.z;
  let distance = Math.min(toSide, toEnd);
  let hit: Player | null = null;

  // Is anyone in the way before that? Keep the nearest.
  for (const player of players) {
    if (player === shooter) continue;
    const d = distanceTo(player, from, direction);
    if (d < distance) {
      distance = d;
      hit = player;
    }
  }

  const at = (d: number) => ({ x: from.x + direction.x * d, z: from.z + direction.z * d });
  if (hit) return { end: at(distance), result: { kind: "player", player: hit } };
  if (toEnd <= toSide && Math.abs(at(toEnd).x) < GOAL_WIDTH / 2) {
    const scorer: Team = direction.z < 0 ? 1 : 2; // the top goal belongs to player 2
    return { end: at(distance + 0.35), result: { kind: "goal", scorer } };
  }
  return { end: at(distance + 0.3), result: { kind: "out" } };
}

// How far along the line is this player? Infinity if the line misses them.
function distanceTo(player: Player, from: Point, direction: Point): number {
  const x = player.x - from.x;
  const z = player.z - from.z;
  const along = x * direction.x + z * direction.z; // closest point on the line
  const missBy = Math.abs(x * direction.z - z * direction.x);
  let nearest = Infinity;
  if (along > 0 && missBy < PLAYER_RADIUS) {
    nearest = along - Math.sqrt(PLAYER_RADIUS ** 2 - missBy ** 2);
  }
  if (player.keeper && direction.z !== 0) {
    const reachArms = z / direction.z; // where the line crosses the outstretched arms
    const armX = direction.x * reachArms - x;
    if (reachArms > 0 && Math.abs(armX) < KEEPER_REACH) nearest = Math.min(nearest, reachArms);
  }
  return nearest;
}
