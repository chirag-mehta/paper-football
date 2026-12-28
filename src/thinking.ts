import { Brain, type Level } from "./brain";
import { lineUp } from "./lineup";
import type { Ball, Player, Team } from "./rules";

// The computer thinks here, in the background (a "web worker"), so the game never stutters.

export type Question =
  | { about: "kick"; ball: Ball; holder: number; players: Player[] } // holder: who has the ball, by their number in the list
  | { about: "place"; players: Player[]; order: Team[] }
  | { about: "everyone"; players: Player[]; order: Team[] };

const QUICK_LOOK = 0.2; // seconds to place each player, when it places everyone at once

let brain: Brain;
let known = ""; // the players it has already thought about
let same: Player[] = [];

self.addEventListener("message", ({ data }: MessageEvent<{ id: number; level: Level; team: Team; question: Question }>) => {
  const { id, level, team, question } = data;
  if (brain?.level !== level || brain.team !== team) brain = new Brain(level, team);
  self.postMessage({ id, answer: answer(question) });
});

function answer(question: Question) {
  if (question.about === "place") return brain.place(question.players, question.order);
  if (question.about === "everyone") {
    const players = [...question.players];
    question.order.forEach((team, i) => {
      const order = question.order.slice(i);
      const [spot] = team === brain.team ? brain.place(players, order, QUICK_LOOK) : lineUp(players, [team]);
      players.push({ team, x: spot.x, z: spot.z, keeper: false });
    });
    return players.slice(question.players.length);
  }
  // Messages carry copies. Keep the first copy, so the brain can see that nobody has moved.
  const now = JSON.stringify(question.players);
  if (now !== known) {
    known = now;
    same = question.players;
  }
  return brain.ideas({ ...question.ball, player: same[question.holder] ?? null }, same);
}
