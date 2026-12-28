import {
  GOAL_WIDTH, PITCH_HEIGHT, PITCH_WIDTH, PLAYER_RADIUS, type Player, type Point, type Team,
  attackingEnd, otherTeam, whyNot,
} from "./rules";

// Places players for people who can't wait to kick. Each team gets a real formation, and then
// every player looks around their own area for the most useful spot.

// Where players stand, seen by a team attacking up the page. Defenders come first.
// (0, 0) is the centre spot and 1 is the edge of the pitch, so they fit a pitch of any size.
const FORMATIONS: Point[][] = [
  [{ x: -0.4, z: 0.5 }, { x: 0.4, z: 0.5 }, { x: 0, z: 0.3 }, { x: -0.46, z: -0.4 }, { x: 0.46, z: -0.4 }], // 2-1-2
  [{ x: -0.37, z: 0.53 }, { x: 0.37, z: 0.53 }, { x: -0.6, z: 0.03 }, { x: 0.6, z: 0.03 }, { x: 0, z: -0.48 }], // 2-2-1
  [{ x: 0, z: 0.56 }, { x: -0.63, z: 0.18 }, { x: 0.63, z: 0.18 }, { x: -0.35, z: -0.45 }, { x: 0.42, z: -0.33 }], // 1-2-2
];
const ROAM = 0.9; // how far a player may move from their place in the formation
const TRIES = 40;
const SHARE = { pass: 1, block: 1.2, shot: 0.8, space: 0.6 }; // what makes a spot useful

// Everyone who still has to be placed, in turn order. Players already on the page stay where they are.
// tries: how many spots each player thinks about.
export function lineUp(placed: Player[], order: Team[], tries = TRIES): Player[] {
  const players = [...placed];
  const formations = { 1: formation(1), 2: formation(2) };
  for (const team of order) {
    // Take the place in the formation that is farthest from any teammate, so no area is left empty.
    const mates = players.filter((p) => p.team === team && !p.keeper);
    const lonely = (place: Point) => Math.min(...mates.map((p) => distance(p, place)), 100);
    const places = formations[team];
    const place = places.reduce((best, next) => (lonely(next) > lonely(best) ? next : best));
    places.splice(places.indexOf(place), 1);
    players.push({ team, ...bestSpot(place, team, players, tries), keeper: false });
  }
  return players.slice(placed.length);
}

function formation(team: Team): Point[] {
  const across = (PITCH_WIDTH / 2) * (Math.random() < 0.5 ? 1 : -1); // sometimes mirrored
  const up = (PITCH_HEIGHT / 2) * (team === 1 ? 1 : -1);
  return FORMATIONS[Math.floor(Math.random() * FORMATIONS.length)].map(({ x, z }) => ({ x: x * across, z: z * up }));
}

function bestSpot(place: Point, team: Team, players: Player[], tries: number): Point {
  let best: Point | null = null;
  let most = -Infinity;
  for (let i = 0; i < tries || !best; i++) {
    const roam = ROAM + Math.max(0, i - tries) * 0.1; // nowhere free? look farther away
    const spot = { x: place.x + (Math.random() * 2 - 1) * roam, z: place.z + (Math.random() * 2 - 1) * roam };
    if (whyNot(spot.x, spot.z, players)) continue;
    const value = usefulness(spot, team, players);
    if (value > most) [best, most] = [spot, value];
  }
  return best;
}

function usefulness(spot: Point, team: Team, players: Player[]) {
  const mates = players.filter((p) => p.team === team);
  const others = players.filter((p) => p.team !== team);
  const goal = (t: Team) => ({ x: 0, z: attackingEnd(t) });

  // Teammates to pass to, a sight of the goal, lines of theirs that we stand on, and room to breathe.
  const passes = mates.filter((mate) => isClear(spot, mate, others)).length / mates.length;
  const corners = [-0.4, 0.4].map((side) => ({ x: side * GOAL_WIDTH, z: attackingEnd(team) }));
  const shot = corners.some((corner) => isClear(spot, corner, players)) ? 1 : 0;
  const theirLines = others.flatMap((from) => [
    [from, goal(otherTeam(team))],
    ...others.filter((to) => to !== from).map((to) => [from, to]),
  ]);
  const blocks = theirLines.filter(([from, to]) => !isClear(from, to, [spot])).length;
  const space = Math.min(...players.map((p) => distance(p, spot)), 2.5) / 2.5;
  return SHARE.pass * passes + SHARE.shot * shot + SHARE.block * Math.min(blocks / 2, 1) + SHARE.space * space;
}

// Can the ball go straight from one place to the other, without touching any of these?
function isClear(from: Point, to: Point, inTheWay: Point[]) {
  const length = distance(from, to);
  const x = (to.x - from.x) / length;
  const z = (to.z - from.z) / length;
  return !inTheWay.some((p) => {
    const along = (p.x - from.x) * x + (p.z - from.z) * z;
    const missBy = Math.abs((p.x - from.x) * z - (p.z - from.z) * x);
    return p !== from && p !== to && along > 0 && along < length && missBy < PLAYER_RADIUS * 1.5;
  });
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
