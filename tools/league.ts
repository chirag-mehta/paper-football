// Lets the computer play itself, without any graphics, to see how good each level really is.
// It uses the same brain, hand and pencil as the game.
//
//   npx rolldown tools/league.ts --file /tmp/league.mjs --platform node && node /tmp/league.mjs [matches] [level level]

import { Brain, LEVELS, type Level } from "../src/brain";
import { Balance, onlyLean } from "../src/flick";
import { Rival } from "../src/rival";
import { FIRST_KICK, GOALS_TO_WIN, KEEPERS, ORDER, type Player, type Point, type Team, kickOff, mayKick, otherTeam, shoot } from "../src/rules";

const FRAME = 1 / 60;
type Side = { brain: Brain; rival: Rival };

function match(levels: Record<Team, Level>) {
  const side = (team: Team): Side => ({ brain: new Brain(levels[team], team), rival: new Rival(levels[team]) });
  const sides = { 1: side(1), 2: side(2) };
  const players: Player[] = [...KEEPERS];
  ORDER.forEach((team, i) => {
    players.push({ team, ...sides[team].brain.place(players, ORDER.slice(i), 0.12)[0], keeper: false });
  });

  const score = { 1: 0, 2: 0 };
  let ball = kickOff(FIRST_KICK);
  let kicks = 0;
  let seconds = 0;
  const missed: number[] = [];
  while (Math.max(score[1], score[2]) < GOALS_TO_WIN && kicks < 1000) {
    const { brain, rival } = sides[ball.team];
    const balance = new Balance();
    balance.hold();
    rival.reset();
    const ideas = brain.ideas(ball, players);
    rival.decide(ideas, ball, false);
    let direction: Point | null = null;
    for (let i = 0; i < 1200 && !direction; i++) {
      const { wanted, pressing } = rival.update(FRAME);
      balance.update(wanted, pressing, onlyLean(ball), FRAME);
      seconds += FRAME;
      if (pressing && balance.slips && mayKick(ball, balance.direction)) direction = balance.direction;
    }
    if (!direction) throw new Error("The computer never managed to kick");
    const meant = ideas[0].direction;
    missed.push((Math.atan2(direction.x * meant.z - direction.z * meant.x, direction.x * meant.x + direction.z * meant.z) * 180) / Math.PI);
    const { result } = shoot(ball, direction, players);
    kicks++;
    if (result.kind === "goal") {
      score[result.scorer]++;
      ball = kickOff(otherTeam(result.scorer));
    } else ball = result.ball;
  }
  return { score, kicks, seconds, missed };
}

const [count = "200", ...only] = process.argv.slice(2);
const names = Object.keys(LEVELS) as Level[];
const pairs = only.length ? [only as Level[]] : names.flatMap((a, i) => names.slice(i).map((b) => [a, b]));
for (const [a, b] of pairs) {
  let wins = 0;
  let goalsA = 0;
  let goalsB = 0;
  let kicks = 0;
  let seconds = 0;
  const missed: number[] = [];
  const matches = Number(count);
  for (let i = 0; i < matches; i++) {
    const a1 = i % 2 === 0; // take turns to kick off
    const played = match(a1 ? { 1: a, 2: b } : { 1: b, 2: a });
    const [forA, forB] = a1 ? [played.score[1], played.score[2]] : [played.score[2], played.score[1]];
    if (forA > forB) wins++;
    goalsA += forA;
    goalsB += forB;
    kicks += played.kicks;
    seconds += played.seconds;
    missed.push(...played.missed);
  }
  const off = Math.sqrt(missed.reduce((sum, m) => sum + m * m, 0) / missed.length);
  console.log(
    `${a} v ${b}: ${a} wins ${((100 * wins) / matches).toFixed(0)}%, goals ${(goalsA / matches).toFixed(1)} to ${(goalsB / matches).toFixed(1)}, ` +
    `${(kicks / (goalsA + goalsB)).toFixed(1)} kicks a goal, ${(seconds / kicks).toFixed(1)} s a kick, misses by ${off.toFixed(1)} degrees`,
  );
}
