// The rules of the game. No drawing here, only decisions.
// Positions are in page units: (0, 0) is the centre spot, z = +4.9 is the bottom goal line.

export type Team = 1 | 2;
export type Player = { team: Team; x: number; z: number; keeper: boolean };

// --- The pitch ---
export const PITCH_WIDTH = 6.8;
export const PITCH_HEIGHT = 9.8;
export const CENTRE_RADIUS = 1;
export const BOX_WIDTH = 3.6; // the penalty boxes
export const BOX_DEPTH = 1.4;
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
export const GOALS_TO_WIN = 5;
export const otherTeam = (team: Team): Team => (team === 1 ? 2 : 1);

export type Point = { x: number; z: number };

// Who has possession, and where. There is no player for kick-offs, throw-ins and corners.
export type Ball = Point & {
  team: Team;
  player: Player | null;
  restart?: "kick-off" | "throw-in" | "corner" | "goal kick";
  noGoal?: boolean; // it went in, but straight from a kick-off or a throw-in
};

export type Shot = {
  end: Point; // where the pencil line stops
  result: { kind: "goal"; scorer: Team } | { kind: "ball"; ball: Ball }; // a goal, or who has the ball next
};

export const kickOff = (team: Team): Ball => ({ team, player: null, x: 0, z: 0, restart: "kick-off" });

// Player 1 attacks the top goal, player 2 the bottom one.
export const attackingEnd = (team: Team) => (team === 1 ? -1 : 1) * (PITCH_HEIGHT / 2);

// A kick-off has to go back into your own half. From the edge of the pitch, you can't kick straight off it.
export function mayKick(ball: Ball, direction: Point) {
  const forward = direction.z * Math.sign(attackingEnd(ball.team));
  if (ball.restart === "kick-off" && forward > -0.05) return false;
  return distanceToEdges(ball, direction).nearest >= 0.01;
}

function distanceToEdges(from: Point, direction: Point) {
  const side = direction.x === 0 ? Infinity : ((Math.sign(direction.x) * PITCH_WIDTH) / 2 - from.x) / direction.x;
  const end = direction.z === 0 ? Infinity : ((Math.sign(direction.z) * PITCH_HEIGHT) / 2 - from.z) / direction.z;
  return { side, end, nearest: Math.min(side, end) };
}

// Follow a straight line until it hits something. direction must have length 1.
export function shoot(ball: Ball, direction: Point, players: Player[]): Shot {
  const at = (d: number) => ({ x: ball.x + direction.x * d, z: ball.z + direction.z * d });
  const edge = distanceToEdges(ball, direction);

  // Is anyone in the way before the edge? Whoever is nearest gets the ball, on either team.
  let distance = edge.nearest;
  let hit: Player | null = null;
  for (const player of players) {
    if (player === ball.player) continue;
    const d = distanceTo(player, ball, direction);
    if (d < distance) {
      distance = d;
      hit = player;
    }
  }
  if (hit) {
    const { team, x, z } = hit;
    return { end: at(distance), result: { kind: "ball", ball: { team, player: hit, x, z } } };
  }

  const other = otherTeam(ball.team);
  const out = at(distance);

  // Over the side: the other team throws it in from there.
  if (edge.side < edge.end) {
    const x = Math.sign(out.x) * (PITCH_WIDTH / 2);
    const next: Ball = { team: other, player: null, x, z: out.z, restart: "throw-in" };
    return { end: at(distance + 0.3), result: { kind: "ball", ball: next } };
  }

  // Over the end. It's a goal between the posts, unless it came straight from a kick-off or a throw-in.
  const end = Math.sign(out.z) * (PITCH_HEIGHT / 2);
  const wentIn = Math.abs(out.x) < GOAL_WIDTH / 2;
  if (wentIn && ball.restart !== "kick-off" && ball.restart !== "throw-in") {
    const scorer: Team = end === attackingEnd(1) ? 1 : 2;
    return { end: at(distance + 0.35), result: { kind: "goal", scorer } };
  }

  // Otherwise: a goal kick if they were attacking that end, a corner if they were defending it.
  let next: Ball;
  if (end === attackingEnd(ball.team)) {
    const keeper = players.find((p) => p.keeper && p.team === other)!;
    next = { team: other, player: keeper, x: keeper.x, z: keeper.z, restart: "goal kick" };
  } else {
    const x = (out.x < 0 ? -1 : 1) * (PITCH_WIDTH / 2);
    next = { team: other, player: null, x, z: end, restart: "corner" };
  }
  next.noGoal = wentIn;
  return { end: at(distance + 0.3), result: { kind: "ball", ball: next } };
}

// How far along the line is this player? Infinity if the line misses them.
function distanceTo(player: Player, from: Point, direction: Point): number {
  const x = player.x - from.x;
  const z = player.z - from.z;
  if (Math.hypot(x, z) < PLAYER_RADIUS) return Infinity; // the line starts under their feet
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

// --- Chances ---
// How much of the goal is open from here: the widest gap you could aim at, in degrees.
export function openGoal(ball: Ball, players: Player[]): number {
  const end = attackingEnd(ball.team);
  const steps = 60;
  let widest = 0;
  let from: number | null = null;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps - 0.5) * GOAL_WIDTH * 0.99 - ball.x;
    const z = end - ball.z;
    const length = Math.hypot(x, z);
    if (length < 0.01) return 0;
    const direction = { x: x / length, z: z / length };
    const { result } = shoot(ball, direction, players);
    const goesIn = result.kind === "goal" && result.scorer === ball.team;
    const angle = (Math.atan2(x, Math.abs(z)) * 180) / Math.PI;
    if (!goesIn) from = null;
    else widest = Math.max(widest, angle - (from ??= angle));
  }
  return widest;
}

// Is this kick heading for the goal, or just past a post? Somebody may still be in the way.
export function onTarget(ball: Ball, direction: Point): boolean {
  if (ball.restart === "kick-off" || ball.restart === "throw-in") return false;
  const reach = (attackingEnd(ball.team) - ball.z) / direction.z;
  return reach > 0 && Math.abs(ball.x + direction.x * reach) < GOAL_WIDTH / 2 + 0.45;
}
