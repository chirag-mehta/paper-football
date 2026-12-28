import { playerMark } from "./drawings";
import type { Football } from "./objects/football";
import { COVER_SCALE } from "./objects/notebook";
import type { Pencil } from "./objects/pencil";
import { type Point, type Team, otherTeam } from "./rules";

// While the menu waits, the pencils sketch little moves on the cover, and the ball shows how
// they go: past the other team, from player to player, and into the goal.

const PLACE = { x: 0, z: 4.35 * COVER_SCALE, width: 9.6, height: 3 }; // under the label
const GOAL = { x: 4.25, depth: 0.45, half: 1 };
const KEEPER = { x: 3.8, z: 0.12 }; // a little too far from the side the shot goes to
const PASS_SPEED = 8; // page units per second
const PAUSE = 0.3; // seconds, with each player
const ADMIRE = 1.6; // seconds, before the next move

// Positions are measured from the middle of the space. The attackers are in the order they get
// the ball, and the last point is where it goes in.
type Move = { attackers: Point[]; defenders: Point[]; finish: Point };
const MOVES: Move[] = [
  {
    attackers: [{ x: -3.9, z: 0.9 }, { x: -1.4, z: -0.95 }, { x: 1.3, z: 0.85 }],
    defenders: [{ x: -2.4, z: 0.8 }, { x: 0, z: -0.85 }, { x: 2.7, z: -0.4 }],
    finish: { x: 4.5, z: 0.72 },
  },
  {
    attackers: [{ x: -3.9, z: -0.9 }, { x: 1, z: 0.95 }],
    defenders: [{ x: -2.2, z: 0.8 }, { x: -0.4, z: -0.55 }, { x: 2.6, z: -0.1 }],
    finish: { x: 4.5, z: 0.72 },
  },
  {
    attackers: [{ x: -3.3, z: 0.1 }, { x: 0.4, z: 1.05 }, { x: 1.7, z: -0.95 }],
    defenders: [{ x: -1.3, z: -0.4 }, { x: -0.1, z: -0.95 }, { x: 2.9, z: 0.4 }],
    finish: { x: 4.5, z: -0.72 },
  },
];

export class Practice {
  private count = 0;
  private drawing = false;
  private route: Point[] = [];
  private leg = 0;
  private time = 0;

  constructor(private pencil: Pencil, private teamPencils: Record<Team, Pencil>, private ball: Football) {}

  update(dt: number) {
    const { pencil, teamPencils, ball } = this;
    if (this.drawing) {
      if (pencil.busy || teamPencils[1].busy || teamPencils[2].busy) return;
      this.drawing = false;
      this.leg = this.time = 0;
      ball.place(this.route[0]);
    }
    this.time += dt;
    if (this.leg >= this.route.length - 1) {
      if (this.time > (this.count ? ADMIRE : 0)) this.sketch();
      return;
    }
    if (this.time < PAUSE) return;

    // Roll to the next player, or into the goal.
    const from = this.route[this.leg];
    const to = this.route[this.leg + 1];
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const direction = { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
    const before = (this.time - dt - PAUSE) * PASS_SPEED;
    if (before < 0) ball.strike(from, direction, 0.01); // squash it, and turn it the right way
    const rolled = Math.min((this.time - PAUSE) * PASS_SPEED, length);
    ball.rollTo({ x: from.x + direction.x * rolled, z: from.z + direction.z * rolled }, dt);
    if (rolled < length) return;
    this.leg++;
    this.time = 0;
    ball.caught(to, this.leg === this.route.length - 1);
  }

  // Rub out the last move and draw the next. The teams take turns, blue to the right, red to the left.
  sketch() {
    const { pencil, teamPencils, ball } = this;
    const move = MOVES[this.count % MOVES.length];
    const team: Team = this.count % 2 === 0 ? 1 : 2;
    const side = team === 1 ? 1 : -1;
    const at = ({ x, z }: Point): Point => ({ x: PLACE.x + x * side, z: PLACE.z + z });
    this.route = [...move.attackers, move.finish].map(at);
    this.count++;
    this.drawing = true;
    ball.rubOut();

    pencil.rubOut(PLACE.x, PLACE.z, PLACE.width, PLACE.height, 1.1, 55);
    const { x, depth, half } = GOAL;
    pencil.draw(`M${x * side} ${-half} L${(x + depth) * side} ${-half} L${(x + depth) * side} ${half} L${x * side} ${half}`, {
      x: PLACE.x, z: PLACE.z, speed: 14, width: 0.07,
    });
    pencil.rest();
    pencil.run(() => {
      const draw = (t: Team, spots: Point[]) => {
        for (const spot of spots.map(at)) {
          teamPencils[t].draw(playerMark({ team: t, ...spot, keeper: false }), { ...spot, speed: 11, width: 0.075 });
        }
        teamPencils[t].rest();
      };
      const other = otherTeam(team);
      const keeper = at({ x: KEEPER.x, z: -Math.sign(move.finish.z) * KEEPER.z });
      teamPencils[other].draw(playerMark({ team: other, ...keeper, keeper: true }, true), { ...keeper, speed: 11, width: 0.075 });
      draw(team, move.attackers);
      draw(other, move.defenders);
    });
  }
}
