import { lineUp } from "./lineup";
import {
  type Ball, PITCH_HEIGHT, PITCH_WIDTH, type Player, type Point, type Team,
  attackingEnd, kickOff, mayKick, otherTeam, shoot, whyNot,
} from "./rules";

// How the computer thinks. No drawing here, only decisions.
//
// Players never move once they are placed, so a match is a map: from every player, throw-in and
// corner, each direction leads to exactly one next place, or into a goal. The computer walks that
// map and asks one question of every kick: who is more likely to score next? To win a race to five
// goals, the best plan is always the one that makes you score next, so nothing else matters.

export type Level = "easy" | "challenging" | "impossible";

export const LEVELS: Record<Level, {
  ahead: number; // how many kicks it thinks ahead, yours as well as its own
  shaky: number; // how badly its hand misses the direction it wants, in degrees
  knowsItsHand: boolean; // does it leave room for that when it aims?
  notices: number; // how likely it is to see each thing it could do, from 0 to 1
  places: "anywhere" | "sensibly" | "cleverly";
  ponders: number; // seconds of thinking over a kick
}> = {
  easy: { ahead: 1, shaky: 9, knowsItsHand: false, notices: 0.6, places: "anywhere", ponders: 0.8 },
  challenging: { ahead: 2, shaky: 4, knowsItsHand: true, notices: 0.95, places: "sensibly", ponders: 1 },
  impossible: { ahead: 60, shaky: 0.8, knowsItsHand: true, notices: 1, places: "cleverly", ponders: 1.1 },
};
const YOUR_HAND = 3; // how accurate it expects you to be, in degrees
const TREMBLE = 1; // the pencil itself is never perfectly still, in degrees
const EVERY_KICK = 0.985; // a goal now is worth a little more than a goal later
const BOREDOM = 0.05; // how much less it likes passing to a player, for every time they had the ball in this attack

// A kick it could make. worth: from -1 (they will score next) to 1 (I will).
export type Idea = { direction: Point; worth: number; leadsTo: string; to?: Player };

const GOAL_1 = -1; // team 1 scores
const GOAL_2 = -2;
const NO = -3; // not allowed

// Everything that can happen from here on.
export class Outlook {
  private places: Ball[] = []; // everywhere the ball can be: with a player, or at a restart
  private leads: Int16Array[] = []; // for each place, where each direction leads
  private worth: Float32Array; // of every place: from -1 (team 2 scores next) to 1 (team 1 does)
  private throwIns: number;

  // hands: how far each team misses by, in degrees.
  constructor(
    private players: Player[], private hands: Record<Team, number>, ahead: number,
    private directions = 720, private stops = 25,
  ) {
    for (const player of players) this.places.push({ team: player.team, player, x: player.x, z: player.z });
    this.throwIns = this.places.length;
    for (const team of [1, 2] as Team[]) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < stops; i++) {
          this.places.push({ team, player: null, x: (side * PITCH_WIDTH) / 2, z: this.stopAt(i), restart: "throw-in" });
        }
      }
    }
    for (const team of [1, 2] as Team[]) {
      for (const side of [-1, 1]) {
        this.places.push({ team, player: null, x: (side * PITCH_WIDTH) / 2, z: attackingEnd(team), restart: "corner" });
      }
    }
    this.places.push(kickOff(1), kickOff(2));

    // Before thinking ahead, all it knows is that having the ball near their goal is good.
    this.worth = Float32Array.from(this.places, ({ team, z }) => {
      const near = 0.5 + z / attackingEnd(team) / 2;
      return (team === 1 ? 1 : -1) * (0.05 + 0.2 * near);
    });
    this.leads = this.places.map((ball) => this.lookAround(ball));
    const rooms = this.places.map((ball, i) => this.blur(this.leads[i].map((to) => (to === NO ? 0 : 1)), hands[ball.team]));

    // Every round looks one kick further ahead.
    for (let round = 1; round < ahead; round++) {
      let change = 0;
      const before = ahead > 5 ? this.worth : this.worth.slice(); // few rounds: exactly that many kicks
      this.places.forEach(({ team }, i) => {
        const values = this.judge(this.leads[i], rooms[i], hands[team], before);
        let best = team === 1 ? -Infinity : Infinity;
        for (const value of values) if (team === 1 ? value > best : value < best) best = value;
        if (!Number.isFinite(best)) best = 0;
        change = Math.max(change, Math.abs(best - this.worth[i]));
        this.worth[i] = best;
      });
      if (change < 0.002) break;
    }
  }

  // How good is it to be here, for this team?
  worthOf(ball: Ball, team: Team) {
    return this.worth[this.placeOf(ball)] * (team === 1 ? 1 : -1);
  }

  // The best kick towards each thing the ball could reach, best first.
  ideas(ball: Ball): Idea[] {
    const { team } = ball;
    const sign = team === 1 ? 1 : -1;
    const leads = this.lookAround(ball);
    const room = this.blur(leads.map((to) => (to === NO ? 0 : 1)), this.hands[team]);
    const values = this.judge(leads, room, this.hands[team], this.worth);
    const best = new Map<number, number>(); // where it leads -> the best direction to get there
    leads.forEach((to, i) => {
      if (to === NO || !Number.isFinite(values[i])) return;
      const now = best.get(to);
      if (now === undefined || values[i] * sign > values[now] * sign) best.set(to, i);
    });
    return [...best]
      .map(([to, i]) => ({ direction: this.direction(i), worth: values[i] * sign, leadsTo: this.nameOf(to, team), to: this.places[to]?.player ?? undefined }))
      .sort((a, b) => b.worth - a.worth);
  }

  private nameOf(to: number, team: Team) {
    if (to < 0) return to === (team === 1 ? GOAL_1 : GOAL_2) ? "goal" : "own goal";
    const place = this.places[to];
    return place.restart ?? (place.team === team ? "pass" : "lost");
  }

  private stopAt = (i: number) => ((i + 0.5) / this.stops - 0.5) * PITCH_HEIGHT;

  private direction(i: number): Point {
    const angle = (i / this.directions) * Math.PI * 2;
    return { x: Math.cos(angle), z: Math.sin(angle) };
  }

  private placeOf({ team, player, restart, x, z }: Ball) {
    if (player) return this.players.indexOf(player);
    const corners = this.throwIns + this.stops * 4;
    if (restart === "kick-off") return corners + 4 + (team - 1);
    const which = (team - 1) * 2 + (x > 0 ? 1 : 0);
    if (restart === "corner") return corners + which;
    const stop = Math.floor((z / PITCH_HEIGHT + 0.5) * this.stops);
    return this.throwIns + which * this.stops + Math.min(Math.max(stop, 0), this.stops - 1);
  }

  private lookAround(ball: Ball) {
    return Int16Array.from({ length: this.directions }, (_, i) => {
      const direction = this.direction(i);
      if (!mayKick(ball, direction)) return NO;
      const { result } = shoot(ball, direction, this.players);
      if (result.kind === "goal") return result.scorer === 1 ? GOAL_1 : GOAL_2;
      return this.placeOf(result.ball);
    });
  }

  // What each direction is worth to team 1, given that the hand may miss.
  private judge(leads: Int16Array, room: Float32Array, hand: number, worth: Float32Array) {
    const values = new Float32Array(leads.length);
    for (let i = 0; i < leads.length; i++) {
      const to = leads[i];
      values[i] = to >= 0 ? worth[to] * EVERY_KICK : to === GOAL_1 ? 1 : to === GOAL_2 ? -1 : 0;
    }
    const spread = this.blur(values, hand);
    for (let i = 0; i < leads.length; i++) spread[i] = leads[i] === NO ? NaN : spread[i] / room[i];
    return spread;
  }

  // Mix every direction with its neighbours. Three simple averages in a row are close to a bell curve.
  private blur(values: ArrayLike<number>, degrees: number) {
    const count = this.directions;
    const reach = Math.round((Math.sqrt(4 * ((degrees / 360) * count) ** 2 + 1) - 1) / 2);
    let from = Float32Array.from(values);
    for (let pass = 0; pass < 3 && reach > 0; pass++) {
      const to = new Float32Array(count);
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += from[(i + count) % count];
      for (let i = 0; i < count; i++) {
        to[i] = sum / (reach * 2 + 1);
        sum += from[(i + reach + 1) % count] - from[(i - reach + count) % count];
      }
      from = to;
    }
    return from;
  }
}

// One computer player, for one match.
export class Brain {
  private outlook: Outlook | null = null;
  private seen: Player[] = [];
  private had = new Map<Player, number>(); // how often each of its players had the ball in this attack

  constructor(readonly level: Level, readonly team: Team) {}

  // What it could do with the ball: what it will do comes first, then what else crossed its mind.
  ideas(ball: Ball, players: Player[]): Idea[] {
    const { ahead, shaky, knowsItsHand, notices } = LEVELS[this.level];
    if (this.seen !== players) {
      this.outlook = new Outlook(players, this.hands(knowsItsHand ? shaky : 0), ahead);
      this.seen = players;
    }
    // Without this, two players can pass to each other forever, because it always looks like a good idea.
    if (ball.restart) this.had.clear();
    if (ball.player) this.had.set(ball.player, (this.had.get(ball.player) ?? 0) + 1);
    const all = this.outlook!.ideas(ball);
    for (const idea of all) if (idea.leadsTo === "pass") idea.worth -= BOREDOM * (this.had.get(idea.to!) ?? 0);
    all.sort((a, b) => b.worth - a.worth);
    const noticed = all.filter((idea) => idea.leadsTo !== "own goal" && Math.random() < notices);
    const ideas = noticed.length ? noticed : all;
    // Two kicks that are just as good? Then don't always pick the same one.
    const equal = ideas.filter((idea) => idea.worth > ideas[0].worth - 0.01).length;
    ideas.unshift(...ideas.splice(Math.floor(Math.random() * equal), 1));
    return ideas;
  }

  private hands(mine: number): Record<Team, number> {
    const own = Math.hypot(mine, TREMBLE);
    return this.team === 1 ? { 1: own, 2: YOUR_HAND } : { 1: YOUR_HAND, 2: own };
  }

  // Where to put the next player: the best spot first, then what else crossed its mind.
  // order: the teams still to place, starting with this one.
  place(players: Player[], order: Team[], seconds = 0.9): Point[] {
    const how = LEVELS[this.level].places;
    if (how !== "cleverly") {
      return Array.from({ length: 3 }, () => lineUp(players, [this.team], how === "sensibly" ? 40 : 1)[0]);
    }

    // Try a spot, imagine the rest of the players going on, and see who would score next.
    const { team } = this;
    const hands = this.hands(LEVELS[this.level].shaky);
    const rest = order.slice(1);
    const imagine = (spot: Point) => {
      const now = [...players, { team, x: spot.x, z: spot.z, keeper: false }];
      const all = [...now, ...lineUp(now, rest, 3)];
      const outlook = new Outlook(all, hands, 14, 180, 7);
      return outlook.worthOf(kickOff(team), team) + outlook.worthOf(kickOff(otherTeam(team)), team);
    };
    const spots: (Point & { total: number; tries: number; worst: number })[] = [];
    for (let i = 0; i < 400 && spots.length < 36; i++) {
      const spot = i < 6
        ? lineUp(players, [team])[0]
        : { x: (Math.random() - 0.5) * PITCH_WIDTH, z: (Math.random() - 0.5) * PITCH_HEIGHT };
      if (!whyNot(spot.x, spot.z, players)) spots.push({ x: spot.x, z: spot.z, total: 0, tries: 0, worst: Infinity });
    }
    // If you have the last word, expect you to use it well. Otherwise expect something ordinary.
    const lastWord = rest.length === 1 && rest[0] !== team;
    const score = (s: (typeof spots)[number]) => (lastWord ? s.worst + s.total / s.tries / 4 : s.total / s.tries);
    const until = performance.now() + seconds * 1000;
    let left = spots;
    for (let round = 0; left.length > 1; round++) {
      for (const spot of left) {
        const worth = imagine(spot);
        spot.total += worth;
        spot.tries++;
        spot.worst = Math.min(spot.worst, worth);
      }
      const late = performance.now() > until;
      left.sort((a, b) => score(b) - score(a));
      if (late || round >= 30) break;
      if (round > 0) left = left.slice(0, Math.max(4, Math.ceil(left.length * 0.6))); // keep thinking about the best ones
    }
    return left.slice(0, 3);
  }
}
