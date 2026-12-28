import type { Meaning } from "./meaning";
import type { Moment } from "./commentary";
import {
  type Ball, type Player, type Point, type Shot, type Team,
  GOALS_TO_WIN, GOAL_WIDTH, PITCH_HEIGHT, attackingEnd, openGoal, otherTeam,
} from "./rules";

// What is there to say about this match? This remembers everything that has happened, and turns it
// into cues for the commentator. No sound here: it only decides what is worth saying.

export type Cue = {
  moment: Moment;
  us: Team; // who the line is about
  weight: Weight;
};

// Small talk fills a silence. News may wait a moment for its turn. Something big cuts in, and
// nothing talks over a goal.
export type Weight = 0 | 1 | 2 | 3;
export const SMALL_TALK = 0;
export const NEWS = 1;
export const BIG = 2;
export const GOAL = 3;

// --- Numbers worth playing with ---
export const REAL_CHANCE = 8; // degrees of open goal
const HOT = 0.6; // how exciting it has to be before a simple pass is thrilling
const COOLING = 0.72; // how much of the excitement is left after each kick
const NEAR_POST = 0.45; // page units
const NEAR_GOAL_LINE = 2.3; // throw-ins closer than this to a goal are special
const LONG_WAY = 6.5; // page units
const FORGOTTEN = 20; // kicks before a player who hasn't had the ball is a forgotten man
const FRESH = 3; // kicks after which a corner or a throw no longer explains a goal
const REST = 9; // kicks before the same story is told again

const times = <T>(counts: Map<T, number>, key: T) => {
  const n = (counts.get(key) ?? 0) + 1;
  counts.set(key, n);
  return n;
};
const oddFrom3 = (n: number) => n >= 3 && n % 2 === 1; // the third time, the fifth, and so on

export class Story {
  private kicks = 0;
  private heat = 0; // how exciting it is, from 0 to 1
  private passes = 0; // in a row
  private touched = new Set<Player>();
  private pairs = new Map<string, number>(); // how often one player has found another
  private stops = new Map<Player, number>(); // interceptions, and saves for a keeper
  private lastPasser: Player | null = null;
  private lastRestart: { kind: "corner" | "throw-in"; team: Team; kick: number } | null = null;
  private lastGoal: { scorer: Team; kick: number } | null = null;
  private lastCorner: { team: Team; kick: number } | null = null;
  private worst = { 1: 0, 2: 0 } as Record<Team, number>; // how far behind each team has been
  private turnedDown = -Infinity; // the kick when a chance to shoot was passed up, and he said so
  private chance = false; // does whoever has the ball have a real chance?
  private gift = false; // did the ball just arrive as a present?
  private told = new Map<Moment, number>(); // when each story was last told

  constructor(private players: Player[]) {}

  // The commentator really said this one. Some stories only pay off if he opened them himself.
  said(moment: Moment) {
    this.told.set(moment, this.kicks);
    if (moment === "turnedDown") this.turnedDown = this.kicks;
  }

  private fresh(moment: Moment) {
    return this.kicks - (this.told.get(moment) ?? -Infinity) >= REST;
  }

  // --- Before the kick: somebody has the ball, and looks around ---
  look(ball: Ball, score: Record<Team, number>): Cue[] {
    const { team: us, restart, player } = ball;
    const goalLine = attackingEnd(us);
    this.chance = openGoal(ball, this.players) >= REAL_CHANCE;
    const gift = this.gift;
    this.gift = false;
    if (this.chance) this.heat = Math.max(this.heat, 0.6);
    if (restart === "kick-off") {
      if (score[1] + score[2] === 0) return [];
      const last = GOALS_TO_WIN - 1;
      if (score[1] === last && score[2] === last) return [{ moment: "decider", us, weight: BIG }];
      return [{ moment: "restart", us, weight: SMALL_TALK }];
    }
    if (this.chance && score[us] === GOALS_TO_WIN - 1) return [{ moment: "matchPoint", us, weight: BIG }];
    if (restart === "corner") {
      const again = this.lastCorner?.team === us && this.kicks - this.lastCorner.kick <= 5;
      this.lastCorner = { team: us, kick: this.kicks };
      return [{ moment: again ? "cornerAgain" : "cornerReady", us, weight: NEWS }];
    }
    if (this.chance) return gift ? [] : [{ moment: "chance", us, weight: NEWS }];
    if (restart === "throw-in") {
      const toGoal = Math.abs(goalLine - ball.z);
      if (toGoal < NEAR_GOAL_LINE) return [{ moment: "throwHigh", us, weight: NEWS }];
      if (PITCH_HEIGHT - toGoal < NEAR_GOAL_LINE) return [{ moment: "throwDeep", us, weight: NEWS }];
      return [{ moment: "throwReady", us, weight: SMALL_TALK }];
    }
    if (player?.keeper) return [{ moment: "keeperHasIt", us, weight: SMALL_TALK }];
    return [];
  }

  // Still no kick.
  wait(ball: Ball): Cue[] {
    return [{ moment: this.chance ? "waitChance" : "wait", us: ball.team, weight: SMALL_TALK }];
  }

  // --- The ball leaves the pencil. He doesn't know where it will end up ---
  strike(ball: Ball, meaning: Meaning, reach: number): Cue[] {
    const us = ball.team;
    if (meaning === "shot") return [{ moment: "shot", us, weight: NEWS }];
    if (ball.restart === "corner") return [{ moment: "cornerIn", us, weight: SMALL_TALK }];
    if (ball.restart === "throw-in") return [{ moment: "throwTaken", us, weight: SMALL_TALK }];
    if (reach > LONG_WAY) return [{ moment: "longOne", us, weight: SMALL_TALK }];
    return [];
  }

  // --- It gets there ---
  land(ball: Ball, { result, end }: Shot, meaning: Meaning, score: Record<Team, number>): Cue[] {
    this.kicks++;
    const cues = result.kind === "goal" ? this.goal(ball, result.scorer, score) : [this.arrival(ball, result.ball, end, meaning)];
    this.heat = Math.min(1, this.heat * COOLING + (this.passes ? 0.12 : 0) + (cues[0].weight >= BIG ? 0.4 : 0));
    return cues;
  }

  private arrival(ball: Ball, next: Ball, end: Point, meaning: Meaning): Cue {
    const us = ball.team;
    const say = (moment: Moment, weight: Weight = NEWS): Cue => ({ moment, us, weight });
    const { player, restart } = next;
    const from = ball.restart;
    const kept = next.team === us && !restart;
    const passedUp = this.kicks - this.turnedDown <= FRESH;
    const before = this.lastPasser;
    this.lastPasser = kept ? ball.player : null;
    this.passes = kept ? this.passes + 1 : 0;
    if (restart === "corner" || restart === "throw-in") this.lastRestart = { kind: restart, team: next.team, kick: this.kicks };
    else if (!kept) this.lastRestart = null;

    // Off the page.
    if (restart) {
      if (next.noGoal && restart === "goal kick") return say("disallowed", BIG);
      if (restart === "corner") return say("cornerGiven", BIG);
      if (from === "corner") return say("cornerWasted");
      if (from === "throw-in" && restart === "throw-in") return say("throwWasted");
      if (restart === "throw-in") return say("throwGiven");
      const pastPost = Math.abs(end.x) - GOAL_WIDTH / 2;
      if (meaning !== "pass" && pastPost < NEAR_POST) return say("near", BIG);
      return say(meaning === "shot" ? "wide" : "overLine");
    }

    const first = !this.touched.has(player!);
    this.touched.add(player!);

    // A teammate has it.
    if (kept) {
      const pair = ball.player && times(this.pairs, `${this.players.indexOf(ball.player)}>${this.players.indexOf(player!)}`);
      if (first && this.kicks > FORGOTTEN && !player!.keeper) return say("firstTouch");
      if (this.passes === 8) return say("run8", BIG);
      if (this.chance && meaning === "pass" && !from && this.fresh("turnedDown")) return say("turnedDown");
      if (from === "corner") return say("cornerFound", BIG);
      if (from === "throw-in") return say("throwFound");
      if (this.passes === 5) return say("run5");
      if (this.passes === 3) return say("run3");
      if (player!.keeper) return say("passBack");
      if (pair && oddFrom3(pair) && this.fresh("samePair")) return say("samePair");
      if (player === before && Math.random() < 0.4) return say("return");
      const toGoal = Math.abs(attackingEnd(us) - next.z);
      const closer = Math.abs(attackingEnd(us) - ball.z) - toGoal > 0.8;
      return say(closer && (this.heat > HOT || toGoal < 2.6) ? "passHot" : "pass");
    }

    // The other team has it.
    if (player!.keeper) {
      if (meaning !== "shot") {
        if (!this.stops.has(player!)) this.stops.set(player!, 0);
        return say("keeperCollects");
      }
      return say(oddFrom3(times(this.stops, player!)) ? "keeperWall" : "save", BIG);
    }
    const stops = times(this.stops, player!);
    if (meaning === "shot") return say("block", BIG);
    if (openGoal(next, this.players) >= REAL_CHANCE) {
      this.gift = true;
      return say("interceptDanger", BIG);
    }
    if (passedUp && this.fresh("turnedDownLost")) return say("turnedDownLost");
    if (oddFrom3(stops) && this.fresh("wall")) return say("wall");
    if (from === "corner") return say("cornerCut");
    if (from === "throw-in") return say("throwCut");
    return say("intercept");
  }

  // The goal, and then the best things to say about it, most interesting first.
  private goal(ball: Ball, us: Team, before: Record<Team, number>): Cue[] {
    const them = otherTeam(us);
    const score = { ...before, [us]: before[us] + 1 };
    const lead = score[us] - score[them];
    const own = us !== ball.team;
    const cue = (moment: Moment, weight: Weight = GOAL): Cue => ({ moment, us, weight });
    const far = Math.abs(attackingEnd(us) - ball.z) > LONG_WAY;
    const scored = own ? "ownGoal"
      : score[us] >= GOALS_TO_WIN ? "winner"
      : ball.restart === "corner" ? "cornerGoal"
      : far ? "goalLong"
      : "goal";

    // How it came about.
    const how: Moment[] = [];
    const keeper = this.players.find((p) => p.keeper && p.team === them)!;
    const start = this.lastRestart;
    const sinceGoal = this.lastGoal ? this.kicks - this.lastGoal.kick : Infinity;
    if (!own && ball.restart !== "corner") {
      if (this.kicks - this.turnedDown <= FRESH) how.push("turnedDownPaid");
      if ((this.stops.get(keeper) ?? 0) >= 3) how.push("keeperBeaten");
      if (start?.team === us && this.kicks - start.kick <= FRESH) how.push(start.kind === "corner" ? "fromCorner" : "fromThrow");
      if (this.passes >= 4) how.push("fromRun");
    }
    // What it does to the match.
    const what: Moment[] = [];
    if (score[us] < GOALS_TO_WIN) {
      if (lead === 0 && this.worst[us] >= 3) what.push("comeback");
      else if (lead === 0 && sinceGoal <= 4) what.push("answer");
      else if (lead > 0 && sinceGoal <= 4 && this.lastGoal!.scorer === us) what.push("twoQuick");
      if (score[us] === GOALS_TO_WIN - 1 && lead > 0) what.push("oneAway");
      else if (lead === 0) what.push("level");
      else if (lead === 1) what.push("ahead");
      else if (lead >= 3) what.push("runaway");
      else if (lead < 0) what.push("pullBack");
    }

    this.worst[them] = Math.max(this.worst[them], lead);
    if (how.includes("keeperBeaten")) this.stops.set(keeper, 0);
    this.lastGoal = { scorer: us, kick: this.kicks };
    this.lastRestart = null;
    this.lastPasser = null;
    this.passes = 0;
    this.turnedDown = -Infinity;
    return [cue(scored), ...[how[0], what[0]].filter(Boolean).map((moment) => cue(moment, NEWS))];
  }

  // --- Full time ---
  end(us: Team, score: Record<Team, number>): Cue[] {
    const lead = score[us] - score[otherTeam(us)];
    const moment = this.worst[us] >= 3 ? "wonComeback" : lead === 1 ? "wonClose" : lead >= 4 ? "wonEasy" : "won";
    return [{ moment, us, weight: GOAL }];
  }
}
