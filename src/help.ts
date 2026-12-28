import { ballPicture } from "./objects/football";
import { easeInOut } from "./view";

// How to play, behind the question mark. Every page is a moving picture that shows itself, until
// you grab it and try. Nothing you do in here touches the match.

const WIDTH = 480;
const HEIGHT = 310;
const INK = "#3a383f";
const BLUE = "#2f66c4";
const RED = "#d2402f";
const YOURS_FOR = 5; // seconds after you let go, before it starts showing again

type Spot = { x: number; y: number };
type Ctx = CanvasRenderingContext2D;

const mix = (a: Spot, b: Spot, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
const between = (time: number, from: number, to: number) => easeInOut(Math.min(Math.max((time - from) / (to - from), 0), 1));

// --- Drawing with a pencil ---
function line(ctx: Ctx, points: Spot[], color = INK, width = 2.6) {
  ctx.strokeStyle = color;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const [off, w] of [[0, width], [1.3, width * 0.5]]) {
    ctx.lineWidth = w;
    ctx.beginPath();
    points.forEach(({ x, y }, i) => ctx.lineTo(x + off * Math.sin(i * 2.1 + x), y + off * Math.cos(i * 1.7 + y)));
    ctx.stroke();
  }
}

function ring(ctx: Ctx, { x, y }: Spot, radius: number, color = BLUE, width = 4) {
  line(ctx, Array.from({ length: 20 }, (_, i) => {
    const a = (i / 18.4) * Math.PI * 2 - 1;
    return { x: x + Math.cos(a) * radius, y: y + Math.sin(a) * radius };
  }), color, width);
}

function cross(ctx: Ctx, { x, y }: Spot, r = 13) {
  line(ctx, [{ x: x - r, y: y - r }, { x: x + r, y: y + r }], RED, 4);
  line(ctx, [{ x: x + r, y: y - r }, { x: x - r, y: y + r }], RED, 4);
}

function goal(ctx: Ctx, x: number, y: number, half: number, deep = 26) {
  ctx.save();
  ctx.globalAlpha *= 0.4;
  for (let i = -half + 13; i < half; i += 13) line(ctx, [{ x: x + i, y }, { x: x + i * 0.9, y: y - deep }], INK, 1);
  for (let i = 9; i < deep; i += 9) line(ctx, [{ x: x - half, y: y - i }, { x: x + half, y: y - i }], INK, 1);
  ctx.restore();
  line(ctx, [{ x: x - half, y }, { x: x - half * 0.9, y: y - deep }, { x: x + half * 0.9, y: y - deep }, { x: x + half, y }], INK, 3);
}

function arrow(ctx: Ctx, from: Spot, angle: number, length: number, color = BLUE) {
  if (length < 8) return;
  const at = (l: number, side = 0) => ({ x: from.x + Math.cos(angle) * l - Math.sin(angle) * side, y: from.y + Math.sin(angle) * l + Math.cos(angle) * side });
  line(ctx, [at(18), at(18 + length)], color, 6);
  line(ctx, [at(5 + length, -11), at(20 + length), at(5 + length, 11)], color, 6);
}

const football = () => (picture ??= ballPicture());
let picture: ReturnType<typeof ballPicture> | undefined;
function ball(ctx: Ctx, { x, y }: Spot, radius: number) {
  const { canvas, edge } = football();
  ctx.fillStyle = "#fffdf5";
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.drawImage(canvas, x - radius * edge, y - radius * edge, radius * edge * 2, radius * edge * 2);
}

function pencil(ctx: Ctx, tip: Spot, top: Spot) {
  const length = far(tip, top);
  ctx.save();
  ctx.translate(tip.x, tip.y);
  ctx.rotate(Math.atan2(top.y - tip.y, top.x - tip.x));
  const part = (from: number, to: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(from * length, -8, (to - from) * length, 16);
  };
  ctx.fillStyle = "#e2bd86";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(length * 0.2, -8);
  ctx.lineTo(length * 0.2, 8);
  ctx.fill();
  part(0.2, 0.78, BLUE);
  part(0.78, 0.87, "#b9bec4");
  part(0.87, 1, "#ee8f90");
  line(ctx, [{ x: 0, y: 0 }, { x: length * 0.2, y: -8 }, { x: length, y: -8 }, { x: length, y: 8 }, { x: length * 0.2, y: 8 }, { x: 0, y: 0 }], INK, 2);
  ctx.restore();
}

// The same hand that helps you on the page
const HAND = new Path2D("M16 38V10C16 3 26.5 3 26.5 10V29C27 23 36 23.5 36 30 37 25.5 45 26 45 33 46 29.5 53 30.5 53 37V48C53 60 46 67 34 67 23 67 19 61 14 53L5.5 42C2 36.5 9 31.5 13 35.5Z");
function hand(ctx: Ctx, { x, y }: Spot, holding: boolean, opacity = 1) {
  if (opacity <= 0) return;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(x, y);
  if (holding) {
    ctx.strokeStyle = "#ffc400";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.scale(holding ? 0.8 : 0.9, holding ? 0.8 : 0.9);
  ctx.translate(-21, -5);
  ctx.fillStyle = "#fffaf0";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.6;
  ctx.lineJoin = "round";
  ctx.fill(HAND);
  ctx.stroke(HAND);
  ctx.restore();
}

function word(ctx: Ctx, text: string, { x, y }: Spot, color: string, size = 44) {
  ctx.font = `${size}px "Patrick Hand"`;
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#fffdf5";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

// --- The pages ---
interface Page {
  name: string;
  title: string;
  more: string;
  start(): void;
  // hold: where someone is holding the picture, or null. showing: nobody is trying it, so show how.
  draw(ctx: Ctx, dt: number, hold: Spot | null, showing: boolean, still: boolean): void;
}

// Pass to a teammate, then score.
class Kick implements Page {
  name = "Kick";
  title = "Pull the pencil back";
  more = "The ball shoots the other way. Pass to your players, then score!";
  private readonly from = { x: 130, y: 236 };
  private readonly mate = { x: 338, y: 172 };
  private readonly goal = { x: 240, y: 52, half: 62 };
  private readonly others = [{ x: 186, y: 142 }, { x: 214, y: 66 }];
  private at: Spot = this.from;
  private lean: Spot = { x: 0, y: 0 };
  private grip: Spot | null = null;
  private moving: { from: Spot; to: Spot; time: number; then: "mate" | "goal" | "lost" } | null = null;
  private rest = 0;
  private time = 0;

  start() {
    this.at = this.from;
    this.moving = null;
    this.rest = this.time = 0;
    this.lean = { x: 0, y: 0 };
  }

  draw(ctx: Ctx, dt: number, hold: Spot | null, showing: boolean, still: boolean) {
    const { at, mate, goal: net, others } = this;
    this.time += dt;
    line(ctx, [{ x: 40, y: net.y }, { x: 440, y: net.y }]);
    goal(ctx, net.x, net.y, net.half, 30);
    others.forEach((o) => cross(ctx, o));
    ring(ctx, mate, 16);
    if (at === this.from) ring(ctx, this.from, 16);

    if (this.moving) return this.roll(ctx, dt);
    if (this.rest > 0) {
      this.rest -= dt;
      ball(ctx, at, 13);
      if (this.rest <= 0) this.start();
      return;
    }

    // Your hand, or the one that shows you.
    const aim = at === this.from ? mate : { x: net.x + 26, y: net.y };
    const way = Math.atan2(at.y - aim.y, at.x - aim.x);
    let wanted = { x: 0, y: 0 };
    const pull = still ? 0.7 : between(this.time, 0.9, 2.2);
    if (hold) {
      this.grip ??= hold;
      wanted = { x: hold.x - this.grip.x, y: hold.y - this.grip.y };
    } else {
      this.grip = null;
      if (showing) wanted = { x: Math.cos(way) * pull * 47, y: Math.sin(way) * pull * 47 };
      else this.time = 0;
    }
    const long = Math.hypot(wanted.x, wanted.y);
    const short = long > 50 ? 50 / long : 1;
    const follow = still ? 1 : 1 - Math.exp(-14 * dt);
    this.lean = mix(this.lean, { x: wanted.x * short, y: wanted.y * short }, follow);
    const { lean } = this;
    const leaning = Math.hypot(lean.x, lean.y);
    const top = { x: at.x + lean.x, y: at.y - 86 + lean.y };
    const out = Math.atan2(-lean.y, -lean.x);
    if (leaning > 6) arrow(ctx, at, out, Math.min(leaning * 1.5, 62));
    ball(ctx, at, 13);
    pencil(ctx, { x: at.x, y: at.y - 6 }, top);
    if (showing) hand(ctx, top, still || this.time > 0.6, still ? 1 : between(this.time, 0.1, 0.4));
    if (leaning > 44 && !still && (hold || showing)) this.shoot(out);
  }

  private shoot(angle: number) {
    const from = { ...this.at };
    let to = from;
    let then: "mate" | "goal" | "lost" = "lost";
    for (let l = 0; l < 600; l += 3) {
      to = { x: from.x + Math.cos(angle) * l, y: from.y + Math.sin(angle) * l };
      const net = this.goal;
      if (this.others.some((o) => far(o, to) < 24)) break;
      if (this.at !== this.mate && far(this.mate, to) < 20) {
        then = "mate";
        break;
      }
      if (to.y < net.y && Math.abs(to.x - net.x) < net.half) {
        to = { x: to.x, y: net.y - 10 };
        then = "goal";
        break;
      }
      if (to.y < net.y || to.y > HEIGHT - 10 || to.x < 12 || to.x > WIDTH - 12) break;
    }
    this.moving = { from, to, time: 0, then };
    this.lean = { x: 0, y: 0 };
    this.grip = null;
  }

  private roll(ctx: Ctx, dt: number) {
    const m = this.moving!;
    m.time += dt;
    const t = Math.min((m.time * 330) / Math.max(far(m.from, m.to), 1), 1);
    const at = mix(m.from, m.to, t);
    line(ctx, [m.from, at], "rgba(58,56,63,0.35)", 3);
    ball(ctx, at, 13);
    if (t < 1) return;
    if (m.then === "goal") word(ctx, "GOAL!", { x: 240, y: 190 }, BLUE, 74);
    if (m.time < far(m.from, m.to) / 330 + (m.then === "goal" ? 1.5 : m.then === "lost" ? 0.8 : 0.35)) return;
    this.moving = null;
    this.time = 0;
    if (m.then === "mate") this.at = this.mate;
    else this.start();
  }
}

// Turn the paper around the ball.
class Turn implements Page {
  name = "Turn";
  title = "Drag the paper to turn it";
  more = "Look from any side before you kick. The arrow keys work too.";
  private readonly middle = { x: 240, y: 200 };
  private angle = 0;
  private grip: number | null = null;
  private time = 0;

  start() {
    this.angle = this.time = 0;
  }

  draw(ctx: Ctx, dt: number, hold: Spot | null, showing: boolean, still: boolean) {
    const { middle } = this;
    const flat = 0.66; // we look at the paper from an angle
    const where = (s: Spot) => Math.atan2((s.y - middle.y) / flat, s.x - middle.x);
    this.time += dt;
    if (hold) {
      this.grip ??= where(hold) - this.angle;
      this.angle = where(hold) - this.grip;
      this.time = 0;
    } else {
      this.grip = null;
      if (showing) {
        const wanted = still ? 0.4 : Math.sin(Math.max(this.time - 0.6, 0) * 1.5) * 0.75;
        this.angle += Math.atan2(Math.sin(wanted - this.angle), Math.cos(wanted - this.angle)) * Math.min(dt * 6, 1);
      } else this.time = 0;
    }

    const turned = ({ x, y }: Spot) => ({
      x: middle.x + x * Math.cos(this.angle) - y * Math.sin(this.angle),
      y: middle.y + (x * Math.sin(this.angle) + y * Math.cos(this.angle)) * flat,
    });
    const path = (points: number[][], color?: string, width?: number) => line(ctx, points.map(([x, y]) => turned({ x, y })), color, width);
    path([[-120, 70], [-120, -190], [120, -190], [120, 70], [-120, 70]]);
    path([[-120, -60], [120, -60]]);
    path([[-60, -190], [-60, -150], [60, -150], [60, -190]]);
    path([[-34, -190], [-31, -212], [31, -212], [34, -190]], INK, 3);
    path(Array.from({ length: 25 }, (_, i) => [Math.cos((i / 24) * Math.PI * 2) * 34, -60 + Math.sin((i / 24) * Math.PI * 2) * 34]));
    for (const [x, y] of [[-70, -100], [70, -30]]) ring(ctx, turned({ x, y }), 12);
    for (const [x, y] of [[60, -110], [-60, 10], [0, -172]]) cross(ctx, turned({ x, y }), 9);
    ball(ctx, middle, 13);
    pencil(ctx, { x: middle.x, y: middle.y - 6 }, { x: middle.x, y: middle.y - 92 });
    if (showing) hand(ctx, turned({ x: 96, y: 40 }), true);
  }
}

export class Help {
  readonly button = document.querySelector<HTMLButtonElement>("#help")!;
  still = false; // for people who prefer less motion
  onOpen = () => {};
  onClose = () => {};
  private card = document.querySelector<HTMLDialogElement>("#help-card")!;
  private canvas = this.card.querySelector("canvas")!;
  private ctx = this.canvas.getContext("2d")!;
  private pages: Page[] = [new Kick(), new Turn()];
  private page = this.pages[0];
  private hold: Spot | null = null;
  private yours = 0; // seconds left before it shows itself again

  constructor() {
    const { canvas, card } = this;
    const sharp = Math.min(window.devicePixelRatio, 2) * 1.1;
    canvas.width = WIDTH * sharp;
    canvas.height = HEIGHT * sharp;
    this.ctx.scale(sharp, sharp);

    const tabs = card.querySelector("nav div")!;
    for (const page of this.pages) {
      const tab = document.createElement("button");
      tab.textContent = page.name;
      tab.addEventListener("click", () => this.turnTo(page));
      tabs.append(tab);
    }
    this.button.addEventListener("click", () => {
      this.button.blur();
      this.turnTo(this.pages[0]);
      card.showModal();
      card.querySelector<HTMLButtonElement>("#help-close")!.focus({ preventScroll: true });
      this.onOpen();
    });
    card.querySelector("#help-close")!.addEventListener("click", () => card.close());
    card.addEventListener("click", (event) => event.target === card && !this.inside(event) && card.close());
    card.addEventListener("close", () => {
      this.hold = null;
      this.onClose();
    });

    const follow = (event: PointerEvent) => {
      const { left, top, width } = canvas.getBoundingClientRect();
      this.hold = { x: ((event.clientX - left) / width) * WIDTH, y: ((event.clientY - top) / width) * WIDTH };
      this.yours = YOURS_FOR;
    };
    canvas.addEventListener("pointerdown", (event) => {
      canvas.setPointerCapture(event.pointerId);
      follow(event);
    });
    canvas.addEventListener("pointermove", (event) => this.hold && follow(event));
    for (const lifted of ["pointerup", "pointercancel"]) canvas.addEventListener(lifted, () => (this.hold = null));
  }

  get open() {
    return this.card.open;
  }

  // Someone is still stuck: over here!
  wave() {
    this.button.classList.remove("waving");
    void this.button.offsetWidth; // makes the browser notice, so it waves again
    this.button.classList.add("waving");
  }

  update(dt: number) {
    if (!this.hold) this.yours -= dt;
    this.ctx.clearRect(0, 0, WIDTH, HEIGHT);
    this.page.draw(this.ctx, dt, this.hold, !this.hold && this.yours <= 0, this.still);
  }

  // A click on the dark part around the card closes it.
  private inside({ clientX: x, clientY: y }: MouseEvent) {
    const { left, right, top, bottom } = this.card.getBoundingClientRect();
    return x >= left && x <= right && y >= top && y <= bottom;
  }

  private turnTo(page: Page) {
    this.page = page;
    this.hold = null;
    this.yours = 0;
    this.button.classList.remove("waving");
    page.start();
    this.card.querySelector("h2")!.textContent = page.title;
    this.card.querySelector("p")!.textContent = page.more;
    this.card.querySelectorAll("nav div button").forEach((tab, i) => tab.setAttribute("aria-pressed", String(this.pages[i] === page)));
  }
}
