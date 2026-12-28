import { type Ball, GOALS_TO_WIN, KEEPERS, ORDER, type Player, type Team } from "./rules";

// Remembers the match in this browser, so you can close the game and carry on later.

const KEY = "paper-football match";
const VERSION = 1; // change this when old matches would no longer fit, for example on a new pitch

export type Match = {
  names: Record<Team, string>;
  score: Record<Team, number>;
  players: Player[];
  ball: Ball;
};

export function saveMatch({ names, score, players, ball }: Match) {
  // The ball remembers who has it by their number in the list, because a copy of a player isn't that player.
  const holder = ball.player ? players.indexOf(ball.player) : -1;
  write(KEY, JSON.stringify({ version: VERSION, names, score, players, ball: { ...ball, player: null }, holder }));
}

export function loadMatch(): Match | null {
  try {
    const { version, names, score, players, ball, holder } = JSON.parse(localStorage.getItem(KEY)!);
    const full = KEEPERS.length + ORDER.length;
    if (version !== VERSION || players.length < KEEPERS.length || players.length > full) return null;
    if (![1, 2].every((team) => names[team] && score[team] < GOALS_TO_WIN)) return null;
    return { names, score, players, ball: { ...ball, player: players[holder] ?? null } };
  } catch {
    return null; // nothing saved, or something we can't read
  }
}

export function forgetMatch() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

// The last names stay in the menu, even after a match is over.
const NAMES = "paper-football names";
export const saveNames = (names: Record<Team, string>) => write(NAMES, JSON.stringify(names));
export function loadNames(): Record<Team, string> {
  try {
    return JSON.parse(localStorage.getItem(NAMES)!) ?? { 1: "", 2: "" };
  } catch {
    return { 1: "", 2: "" };
  }
}

function write(key: string, text: string) {
  try {
    localStorage.setItem(key, text);
  } catch {} // private windows can refuse. The game still works, it just forgets
}
