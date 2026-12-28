import { type Ball, type Player, type Point, type Shot, GOAL_WIDTH, attackingEnd, mayKick, shoot } from "./rules";

// What was that kick meant to be? Nobody tells us, so we look at what the player was probably aiming
// at: hands miss by a few degrees, and whatever lies just beside the line may be what they wanted.

export type Meaning = "shot" | "pass" | "unsure";

const HAND = 3.5; // how far people miss by, in degrees
const LOOK = 9; // how far to either side we look
const SURE = 2; // how much likelier one has to be than the other
const CLOSE_BY = 0.8; // page units: anyone this close to the line might still get the ball
const NEAR_POST = 0.45; // page units

export function meaningOf(ball: Ball, direction: Point, players: Player[]): Meaning {
  let shot = 0;
  let pass = 0;
  for (let miss = -LOOK; miss <= LOOK; miss += 0.5) {
    const angle = (miss * Math.PI) / 180;
    const aim = {
      x: direction.x * Math.cos(angle) - direction.z * Math.sin(angle),
      z: direction.x * Math.sin(angle) + direction.z * Math.cos(angle),
    };
    if (!mayKick(ball, aim)) continue;
    const likely = Math.exp(-((miss / HAND) ** 2) / 2);
    const { result } = shoot(ball, aim, players);
    if (result.kind === "goal") shot += result.scorer === ball.team ? likely : 0;
    else if (result.ball.player && result.ball.team === ball.team && !result.ball.restart) pass += likely;
  }
  // Straight at the goal, with nobody on their side to aim for: they had a go, even if it was hopeless.
  if (!pass && !shot) return aimedAtGoal(ball, direction) ? "shot" : "unsure";
  if (shot > pass * SURE) return "shot";
  if (pass > shot * SURE) return "pass";
  return "unsure";
}

function aimedAtGoal(ball: Ball, direction: Point) {
  if (ball.restart === "kick-off" || ball.restart === "throw-in") return false;
  const reach = (attackingEnd(ball.team) - ball.z) / direction.z;
  return reach > 0 && reach < 5 && Math.abs(ball.x + direction.x * reach) < GOAL_WIDTH / 2 + NEAR_POST;
}

// A pass that misses everybody can still end up at the goal. After how far is that clear to everyone
// watching? Infinity if it never is. It is the same for a goal and a near miss, so it gives nothing away.
export function opensUp(ball: Ball, direction: Point, { end, result }: Shot, players: Player[]) {
  if (ball.restart === "kick-off" || ball.restart === "throw-in") return Infinity;
  const goalLine = attackingEnd(ball.team);
  const stopped = result.kind === "ball" && result.ball.restart !== "goal kick";
  if (stopped || Math.sign(end.z) !== Math.sign(goalLine) || Math.abs(end.x) > GOAL_WIDTH / 2 + NEAR_POST) return Infinity;
  let last = 0;
  for (const player of players) {
    if (player === ball.player) continue;
    const x = player.x - ball.x;
    const z = player.z - ball.z;
    const along = x * direction.x + z * direction.z;
    if (Math.abs(x * direction.z - z * direction.x) < CLOSE_BY) last = Math.max(last, along);
  }
  return last;
}
