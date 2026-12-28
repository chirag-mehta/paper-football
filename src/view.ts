import * as THREE from "three";
import { type Ball, type Point, attackingEnd } from "./rules";

// Where we look from. There are two ways to see the game: the whole pitch, which
// never moves, and the kicking view, from behind whoever has the ball.

// angle: 0 is level with the desk, 90 is straight above it.
// width and height: how much of the desk must fit on screen.
// lookZ: how far down the page we look. Looking past the middle leaves room for text at the top.
const MENU = { angle: 89.9, width: 12.4, height: 16.8, lookZ: 0 };
// The very start: low behind the pencil, looking up the cover at the title.
const LOW = { x: -0.3, above: 11.5, behind: 14, lookZ: 0.75 };
const PITCH = { angle: 62, width: 17, height: 19.6, lookZ: -0.9 };
// Page units from the player. Straight behind, so that up on the screen is straight at the goal,
// and high enough to see over the pencil.
const KICK = { behind: 6.6, above: 7.6 };
// Your hand must never hide the keeper, so the camera rises until it can see over it.
const HAND = 3.9; // how high the hand reaches above the page
const KEEPER_ROOM = 0.9; // how much we want to see in front of the goal line
const HIGHEST = 14.5;

// At a kick-off the ball goes backwards, so step back until your whole half is in the picture.
const KICK_OFF = { behind: 9.9, above: 9.8 };

// Corners and throw-ins: closer to the touchline, looking along it into the box.
const FROM_EDGE = { behind: 6.4, above: 6.6 };
// Somebody across the table has the ball: stay on our own side, and look up the page at them.
const ACROSS = { angle: 50, near: 9.6, close: 6.8, perUnit: 0.62, towardsUs: 0.4 };
// Following a shot at goal: low, just behind the ball.
const CHASE = { behind: 5, above: 3.5, ahead: 2.2, glide: 3.2 };
const JOLT_SECONDS = 0.32;

const GLIDE = 4; // higher = faster camera

const mix = THREE.MathUtils.lerp;
export const easeInOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);

type Pose = { from: THREE.Vector3; to: THREE.Vector3 }; // from the eye, to what it looks at

export class View {
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  risen = 1; // 0 = low behind the pencil, for the intro, 1 = looking down at the menu
  opened = 0; // 0 = looking down at the menu, 1 = looking at the pitch
  beforeCut = () => {}; // called just before the camera jumps
  cutsOnly = false; // for people who prefer less motion
  private ball: Ball | null = null; // whose shoulder we look over, or null for the whole pitch
  private pose: Pose = { from: new THREE.Vector3(), to: new THREE.Vector3() };
  private across = 0; // or, when we watch them from the other side of the table, how far away we are
  private cutting = false;
  private chasing: { ball: Point; direction: Point } | null = null;
  private jolted = { x: 0, z: 0, size: 0, time: 1 };
  push = 0; // from 0 to 1: lean in, while somebody presses
  turned = 0; // how far the player has turned the view around the ball, in radians
  private started = false; // has anything been on screen yet?

  // Look over the shoulder of whoever has the ball, at the goal they attack.
  kick(ball: Ball) {
    this.moveTo({ ...ball });
  }

  // Watch the other side play, from where we sit. Call it again to follow the ball.
  // close: lean in, because it is coming at our goal.
  watch(ball: Ball, close = false) {
    this.moveTo({ ...ball }, close ? ACROSS.close : ACROSS.near);
  }

  // Walk around the ball. It lasts until the ball moves on.
  turn(angle: number) {
    this.turned += angle;
  }

  wholePitch() {
    this.moveTo(null);
  }

  // Fly low behind the ball. Call it every frame with where the ball is.
  chase(ball: Point, direction: Point) {
    const starting = !this.chasing;
    if (starting) this.stayTurned();
    this.chasing = { ball, direction };
    if (starting) this.cutIfTurning();
  }

  // A bump, like the desk was hit. size is in page units.
  jolt({ x, z }: Point, size: number) {
    if (!this.cutsOnly) this.jolted = { x, z, size, time: 0 };
  }

  // Where the mouse is, on an imaginary sheet of glass this high above the desk.
  onGlass(mouse: THREE.Vector2, height: number) {
    this.ray.setFromCamera(mouse, this.camera);
    this.glass.constant = -height;
    return this.ray.ray.intersectPlane(this.glass, new THREE.Vector3());
  }
  private ray = new THREE.Raycaster();
  private glass = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // Page directions as seen on screen: x to the right, z towards us.
  onScreen(x: number, y: number, z: number) {
    const { from, to } = this.seen();
    const back = new THREE.Vector3(from.x - to.x, 0, from.z - to.z).normalize();
    return new THREE.Vector3(back.z * x + back.x * z, y, -back.x * x + back.z * z);
  }

  // Which way we look along the page: 0 is up the page, and it grows anticlockwise.
  get heading() {
    const { from, to } = this.seen();
    return Math.atan2(from.x - to.x, from.z - to.z);
  }

  // Would this point on the page be in the picture right now?
  canSee({ x, z }: Point) {
    const spot = new THREE.Vector3(x, 0, z).project(this.camera);
    return Math.abs(spot.x) < 0.92 && spot.y > -0.92 && spot.y < 0.72 && spot.z < 1; // the top is for text
  }

  update(dt: number) {
    if (this.cutting) {
      if (this.started) this.beforeCut();
      this.pose = this.wanted();
      this.cutting = false;
    }
    const { from, to } = this.wanted();
    const pull = this.opened < 1 ? 1 : 1 - Math.exp(-(this.chasing ? CHASE.glide : GLIDE) * dt);
    this.pose.from.lerp(from, pull);
    this.pose.to.lerp(to, pull);
    const seen = this.seen();
    this.camera.position.copy(seen.from);
    if (this.push && !this.cutsOnly) this.camera.position.lerp(seen.to, this.push * 0.07);
    this.camera.lookAt(seen.to);
    this.jolted.time += dt;
    const shake = this.jolted.size * Math.max(1 - this.jolted.time / JOLT_SECONDS, 0) ** 2 * Math.cos(this.jolted.time * 42);
    this.camera.position.x += this.jolted.x * shake;
    this.camera.position.z += this.jolted.z * shake;
    this.camera.position.y -= Math.abs(shake) * 0.5;
    this.camera.updateMatrixWorld();
    this.started = true;
  }

  // Fit the picture to the window. Returns the size of one page unit in the menu, in pixels.
  resize(width: number, height: number) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    return Math.min(height / MENU.height, width / MENU.width);
  }

  // Glide if we stay facing roughly the same way. Otherwise cut, because swinging round makes you dizzy.
  private moveTo(ball: Ball | null, across = 0) {
    this.stayTurned();
    this.ball = ball;
    this.across = across;
    this.chasing = null;
    this.push = 0;
    this.cutIfTurning();
  }

  private cutIfTurning() {
    const facing = ({ from, to }: Pose) => new THREE.Vector2(to.x - from.x, to.z - from.z).normalize();
    const turn = facing(this.pose).dot(facing(this.wanted()));
    if (turn < 0.6 || this.cutsOnly) this.cutting = true;
  }

  // The pose, after the player has turned it around the ball.
  private seen(): Pose {
    const { ball, turned, pose } = this;
    if (!ball || !turned) return pose;
    const around = (point: THREE.Vector3) => {
      const middle = new THREE.Vector3(ball.x, 0, ball.z);
      return point.clone().sub(middle).applyAxisAngle(this.camera.up, turned).add(middle);
    };
    return { from: around(pose.from), to: around(pose.to) };
  }

  // Before moving on: start from what is on screen now, and forget the turning.
  private stayTurned() {
    this.pose = this.seen();
    this.turned = 0;
  }

  private wanted(): Pose {
    if (this.chasing) {
      const { ball, direction } = this.chasing;
      const room = Math.max(1, 1.25 / this.camera.aspect);
      return {
        from: new THREE.Vector3(ball.x - direction.x * CHASE.behind * room, CHASE.above * room, ball.z - direction.z * CHASE.behind * room),
        to: new THREE.Vector3(ball.x + direction.x * CHASE.ahead, 0, ball.z + direction.z * CHASE.ahead),
      };
    }
    if (!this.ball) return this.above();
    return this.across ? this.facing(this.ball) : this.behind(this.ball);
  }

  private above(): Pose {
    const blend = (key: "angle" | "lookZ") => mix(MENU[key], PITCH[key], this.opened);
    const angle = THREE.MathUtils.degToRad(blend("angle"));
    const distance = mix(this.distanceFor(MENU), this.distanceFor(PITCH), this.opened);
    const to = new THREE.Vector3(0, 0, blend("lookZ"));
    const from = new THREE.Vector3(0, Math.sin(angle) * distance, to.z + Math.cos(angle) * distance);
    if (this.risen < 1) {
      const room = Math.max(1, 1.35 / this.camera.aspect);
      const low = new THREE.Vector3(LOW.x, LOW.above * room, LOW.lookZ + (LOW.behind - LOW.lookZ) * room);
      from.lerpVectors(low, from, this.risen);
      to.lerpVectors(new THREE.Vector3(LOW.x, 0, LOW.lookZ), to, this.risen);
    }
    return { from, to };
  }

  // Close enough to feel close, and far enough to see both the ball and the goal it threatens: ours.
  private facing({ x, z, team }: Ball): Pose {
    const goal = attackingEnd(team);
    const far = Math.abs(goal - z);
    const angle = THREE.MathUtils.degToRad(ACROSS.angle);
    const distance = (this.across + far * ACROSS.perUnit) * Math.max(1, 1.25 / this.camera.aspect);
    const to = new THREE.Vector3(x * 0.5, 0, mix(z, goal, ACROSS.towardsUs));
    const us = Math.sign(goal);
    return { from: new THREE.Vector3(to.x, Math.sin(angle) * distance, to.z + us * Math.cos(angle) * distance), to };
  }

  private behind(ball: Ball): Pose {
    const end = attackingEnd(ball.team);
    // Corners and throw-ins look at the area in front of the goal, everyone else at the goal itself.
    const fromEdge = ball.restart === "corner" || ball.restart === "throw-in";
    const goal = new THREE.Vector3(0, 0, fromEdge ? end * (ball.restart === "corner" ? 0.74 : 0.6) : end);
    const spot = new THREE.Vector3(ball.x, 0, ball.z);
    const far = goal.distanceTo(spot);
    const forward = goal.sub(spot).normalize();
    const room = Math.max(1, 1.25 / this.camera.aspect); // step back in narrow windows
    const place = ball.restart === "kick-off" ? KICK_OFF : fromEdge ? FROM_EDGE : KICK;
    const from = spot.clone().addScaledVector(forward, -place.behind * room);
    from.y = place.above * room;
    if (place === KICK_OFF) return { from, to: spot.addScaledVector(forward, -0.9) };
    if (fromEdge) return { from, to: spot.addScaledVector(forward, 2.2) };
    // A line from the camera, over the hand, reaches the page just in front of the keeper.
    const overHand = HAND * (1 + (place.behind * room) / Math.max(far - KEEPER_ROOM, 0.5));
    from.y = THREE.MathUtils.clamp(overHand, from.y, HIGHEST * room);
    return { from, to: spot.addScaledVector(forward, 1.9 + far * 0.12) }; // look up more when the goal is far
  }

  private distanceFor({ width, height }: typeof MENU) {
    const halfView = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return Math.max(height, width / this.camera.aspect) / 2 / halfView;
  }
}
