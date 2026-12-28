import { LEVELS, type Level } from "./brain";
import { type Ball, GOALS_TO_WIN, KEEPERS, ORDER, type Player, type Team } from "./rules";

// Remembers the match in this browser, so you can close the game and carry on later.

const KEY = "paper-football match";
const VERSION = 1; // change this when old matches would no longer fit, for example on a new pitch

export type Match = {
  level: Level | null; // of the computer, or null when two people play
  names: Record<Team, string>;
  score: Record<Team, number>;
  players: Player[];
  ball: Ball;
};

export function saveMatch({ level, names, score, players, ball }: Match) {
  // The ball remembers who has it by their number in the list, because a copy of a player isn't that player.
  const holder = ball.player ? players.indexOf(ball.player) : -1;
  write(KEY, JSON.stringify({ version: VERSION, level, names, score, players, ball: { ...ball, player: null }, holder }));
}

export function loadMatch(): Match | null {
  try {
    const { version, level = null, names, score, players, ball, holder } = JSON.parse(localStorage.getItem(KEY)!);
    const full = KEEPERS.length + ORDER.length;
    if (version !== VERSION || players.length < KEEPERS.length || players.length > full) return null;
    if (![1, 2].every((team) => names[team] && score[team] < GOALS_TO_WIN)) return null;
    if (level !== null && !(level in LEVELS)) return null;
    return { level, names, score, players, ball: { ...ball, player: players[holder] ?? null } };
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

// Who you played against last time.
const OPPONENT = "paper-football opponent";
export type Opponent = { computer: boolean; level: Level };
export const saveOpponent = (opponent: Opponent) => write(OPPONENT, JSON.stringify(opponent));
export function loadOpponent(): Opponent {
  try {
    const { computer, level } = JSON.parse(localStorage.getItem(OPPONENT)!);
    if (level in LEVELS) return { computer: Boolean(computer), level };
  } catch {}
  return { computer: true, level: "easy" };
}

// Has anyone here turned the view yet? If so, the arrows that show how can fade.
const TURNED = "paper-football turned";
export const saveTurned = () => write(TURNED, "yes");
export function loadTurned() {
  try {
    return localStorage.getItem(TURNED) === "yes";
  } catch {
    return false;
  }
}

// Does anyone here know how to kick yet? If not, a drawn hand is quick to help.
const KICKED = "paper-football kicked";
export const saveKicked = () => write(KICKED, "yes");
export function loadKicked() {
  try {
    return localStorage.getItem(KICKED) === "yes";
  } catch {
    return false;
  }
}

function write(key: string, text: string) {
  try {
    localStorage.setItem(key, text);
  } catch {} // private windows can refuse. The game still works, it just forgets
}
