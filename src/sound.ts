import { Commentator } from "./commentary";
import { type Loop, loadRecordings, noise, type Recording, type Recordings } from "./recordings";
import type { Team } from "./rules";
import type { Cue } from "./story";
import { RecordedVoice } from "./voice";

// Every sound in the game. The crowd, the whistle and the commentator are recordings. The pencil,
// the ball, the music and everything else on the table is worked out by the browser.

// --- How loud each part is, from 0 to 1 ---
const LOUDNESS = { crowd: 0.9, music: 0.55, effects: 0.95, voice: 1.35, whistle: 0.75 };
// How far the crowd and the music sink while somebody else has something to say.
const UNDER = { voice: 0.38, whistle: 0.45 };

// --- The music: 16 steps to a bar ---
const BEATS_PER_MINUTE = { start: 112, perGoal: 2.5 }; // a close match gets faster and faster
const KICK = "x..x....x.x.....";
const CLAP = "....x.......x.x.";
const HAT = "..x...x...x...x.";
// Steps up from A, one number per half note. "." is a rest.
const BASS = [0, 0, -4, -4, 3, 3, -2, -2]; // one for each half bar, over four bars
const STEPS = 64; // four bars
export type Mood = "intro" | "menu" | "placing" | "playing" | "goal" | "won";
// During play there is no music, just like in a real stadium.
const MOODS: Record<Mood, { music: number; murmur: number; singing: number }> = {
  intro: { music: 0, murmur: 0.4, singing: 0 }, // a stadium, far away
  menu: { music: 0.75, murmur: 0.12, singing: 0 },
  placing: { music: 0.3, murmur: 0.6, singing: 0.25 },
  playing: { music: 0, murmur: 0.8, singing: 0.75 },
  goal: { music: 0.35, murmur: 1, singing: 0.9 },
  won: { music: 0.7, murmur: 0.9, singing: 1 },
};

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private crowdBus!: GainNode;
  private musicBus!: GainNode;
  private musicTone!: BiquadFilterNode;
  private effects!: GainNode;
  private around!: GainNode; // the crowd and the music, which make way for the whistle
  private under!: GainNode; // and for the commentator
  private scribbling!: GainNode;
  private hiss!: AudioBuffer;
  private recordings: Partial<Recordings> = {};
  private layers: Partial<Record<Loop, GainNode>> = {}; // always playing, and turned up and down
  private commentator: Commentator | null = null;
  private wasTalking = false;
  private singers: Team | null = null;
  private tempo = BEATS_PER_MINUTE.start;
  private isClapping = false; // everyone together, to get behind a player who is taking their time
  private mood: Mood = "intro";
  private strain = 0;
  private nextRoll = 0;
  private nextBeat = 0;
  onSaid = (_: Cue) => {}; // called when the commentator has really said something
  heart = 0; // how hard a heart is beating, from 0 to 1. For moments that matter
  private step = 0;
  private stepTime = 0;
  muted = localStorage.getItem("muted") === "yes";

  // Browsers only allow sound after a click or a key press. Call this from one.
  wake() {
    if (this.ctx?.state !== "running") this.ctx?.resume();
  }

  // Would anything be heard right now? If the sound is off on purpose, there is nothing to wait for.
  get ready() {
    return this.muted || this.ctx?.state === "running";
  }

  // Get everything ready, so it can start the moment it is allowed to.
  prepare() {
    const ctx = (this.ctx = new AudioContext());
    const gain = (value: number, to: AudioNode) => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    };
    const limiter = ctx.createDynamicsCompressor(); // stops loud moments from crackling
    limiter.threshold.value = -10;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    // Then round off any peak that still gets through, so it can never crackle.
    const soft = ctx.createWaveShaper();
    soft.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.6) * 0.95);
    limiter.connect(gain(0.6, soft));
    soft.connect(ctx.destination);
    this.master = gain(this.muted ? 0 : 1, limiter);
    this.effects = gain(LOUDNESS.effects, this.master);
    this.around = gain(1, this.master);
    this.under = gain(1, this.around);
    this.crowdBus = gain(LOUDNESS.crowd, this.under);
    this.musicTone = ctx.createBiquadFilter();
    this.musicTone.frequency.value = 12000;
    this.musicTone.connect(gain(LOUDNESS.music, this.under));
    this.musicBus = gain(0, this.musicTone);
    this.hiss = noise(ctx, 2);

    // Pencil on paper: always running, turned up only while something is drawn.
    const paper = ctx.createBiquadFilter();
    paper.type = "bandpass";
    paper.frequency.value = 3400;
    paper.Q.value = 0.8;
    this.scribbling = gain(0, this.effects);
    const lead = ctx.createBufferSource();
    lead.buffer = this.hiss;
    lead.loop = true;
    lead.connect(paper).connect(this.scribbling);
    lead.start();

    const voice = new RecordedVoice(ctx, this.microphone(ctx, gain(LOUDNESS.voice, this.master)));
    this.commentator = new Commentator(voice, (cue) => this.onSaid(cue));

    this.stepTime = ctx.currentTime + 0.1;
    this.setMood(this.mood);
    loadRecordings(ctx).then((recordings) => {
      this.recordings = recordings;
      for (const name of ["murmur", "singing-1", "singing-2", "jeer", "clapping"] as Loop[]) {
        const buffer = recordings[name];
        if (!buffer) continue;
        const loop = ctx.createBufferSource();
        loop.buffer = buffer;
        loop.loop = true;
        loop.connect((this.layers[name] = gain(0, this.crowdBus)));
        loop.start(0, Math.random() * buffer.duration); // no two matches sound the same
      }
      this.settle(0.8);
    });
    document.addEventListener("visibilitychange", () => (document.hidden ? ctx.suspend() : ctx.resume()));
  }

  // A commentator's microphone: no rumble, clear words, and quiet words almost as loud as shouts.
  private microphone(ctx: AudioContext, to: AudioNode) {
    const rumble = ctx.createBiquadFilter();
    rumble.type = "highpass";
    rumble.frequency.value = 130;
    const clear = ctx.createBiquadFilter();
    clear.type = "peaking";
    clear.frequency.value = 3000;
    clear.gain.value = 4;
    const even = ctx.createDynamicsCompressor();
    even.threshold.value = -22;
    even.ratio.value = 3;
    rumble.connect(clear).connect(even).connect(to);
    return rumble;
  }

  // Give the commentator something to say. See commentary.ts.
  say(...cues: Parameters<Commentator["say"]>) {
    if (this.ctx?.state === "running") this.commentator?.say(...cues);
  }

  toggle() {
    this.muted = !this.muted;
    localStorage.setItem("muted", this.muted ? "yes" : "no");
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  setMood(mood: Mood) {
    this.mood = mood;
    this.settle(mood === "goal" ? 0.05 : 0.5);
  }

  // Start the music right now, from its first beat.
  drop() {
    this.setMood("menu");
    if (!this.ctx) return;
    this.step = 0;
    this.stepTime = this.ctx.currentTime + 0.01;
    this.musicBus.gain.setTargetAtTime(MOODS.menu.music, this.ctx.currentTime, 0.01);
  }

  // The music gets faster with every goal.
  follow(goals: number) {
    this.tempo = BEATS_PER_MINUTE.start + BEATS_PER_MINUTE.perGoal * goals;
  }

  // Whose fans are singing.
  sing(team: Team | null) {
    if (team === this.singers) return;
    this.singers = team;
    this.settle(team ? 0.7 : 0.18); // a song swells, and a kick cuts it short
  }

  // The crowd claps along.
  clap(clapping: boolean) {
    if (clapping === this.isClapping) return;
    this.isClapping = clapping;
    this.settle(0.4);
  }

  // Beats of music played so far, for anything that should move in time with it.
  get beats() {
    if (!this.ctx) return performance.now() / 520;
    return this.played - ((this.stepTime - this.ctx.currentTime) * this.tempo) / 60;
  }
  private played = 0;

  // The finger pressing down. The singing sinks away, the stadium holds its breath, a drum rolls
  // faster and faster, and the other team's fans whistle.
  tension(strain: number) {
    if (strain === this.strain) return;
    this.strain = strain;
    this.settle(0.1);
  }

  private settle(seconds: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const { music, murmur, singing } = MOODS[this.mood];
    const { strain, singers, layers } = this;
    const ease = (value: AudioParam | undefined, target: number) => value?.setTargetAtTime(target, now, seconds);
    ease(this.musicBus.gain, music * (1 - strain * 0.6));
    ease(this.musicTone.frequency, 12000 * (1 - strain) ** 3 + 260);
    ease(layers.murmur?.gain, murmur + strain * 0.5);
    const song = singing * (1 - strain * 0.6) * (this.isClapping ? 0.4 : 1);
    ease(layers["singing-1"]?.gain, singers === 1 ? song : 0);
    ease(layers["singing-2"]?.gain, singers === 2 ? song : 0);
    ease(layers.jeer?.gain, strain * 0.8);
    ease(layers.clapping?.gain, this.isClapping ? 0.9 : 0);
  }

  // Every frame. Notes are planned a little ahead, because frames are far too uneven to keep time.
  update(drawing: boolean) {
    const { ctx } = this;
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    this.scribbling.gain.setTargetAtTime(drawing ? 0.1 + 0.07 * Math.sin(now * 31) : 0, now, 0.015);

    this.commentator?.update();
    const talking = this.commentator?.talking ?? false;
    if (talking !== this.wasTalking) {
      this.wasTalking = talking;
      this.under.gain.setTargetAtTime(talking ? UNDER.voice : 1, now, talking ? 0.05 : 0.35);
    }

    if (this.stepTime < now - 0.3) this.stepTime = now; // we were asleep
    while (this.stepTime < now + 0.15) {
      this.playStep(this.step, this.stepTime);
      this.step = (this.step + 1) % STEPS;
      this.stepTime += 60 / this.tempo / 4;
      this.played += 0.25;
    }
    if (this.heart > 0.05 && now > this.nextBeat) {
      this.drum(now, 46, 0.5 + this.heart * 0.7, this.effects);
      this.drum(now + 0.16, 40, 0.35 + this.heart * 0.5, this.effects);
      this.nextBeat = now + 60 / (62 + this.heart * 75);
    }
    if (this.strain > 0.05 && now > this.nextRoll) {
      this.drum(now, 75 + this.strain * 40, 0.1 + this.strain * 0.35, this.effects);
      this.nextRoll = now + 0.24 - this.strain * 0.17;
    }
  }

  private playStep(step: number, at: number) {
    if (!MOODS[this.mood].music) return;
    const beat = step % 16;
    if (KICK[beat] === "x") this.drum(at, 62, 0.9, this.musicBus);
    if (CLAP[beat] === "x") this.burst(at, 1500, 0.13, 0.5, this.musicBus, 1);
    if (HAT[beat] === "x") this.burst(at, 8000, 0.04, 0.13, this.musicBus, 1);
    const note = BASS[Math.floor(step / 8)];
    if (beat % 4 !== 2) this.pluck(at, 55 * 2 ** (note / 12), beat % 8 === 0 ? 0.42 : 0.25);
  }

  // --- One-off sounds ---

  // Fingers and leather: a low punch, a slap, and the scratch of the mark.
  kick() {
    this.now((at) => {
      this.drum(at, 95, 1.3, this.effects);
      this.burst(at, 1900, 0.05, 0.9, this.effects, 0.8);
      this.burst(at + 0.015, 4200, 0.09, 0.45, this.effects, 1.2);
      this.wood(at + 0.2, 0.35); // the pencil hits the page, and bounces
      this.wood(at + 0.32, 0.18);
      this.wood(at + 0.4, 0.08);
    });
  }

  // Your finger lands on the rubber.
  grab() {
    this.now((at) => this.wood(at, 0.22, 420));
  }
  // The pencil creaks as it leans. near: how close it is to slipping, from 0 to 1.
  creak(near: number) {
    this.now((at) => {
      this.wood(at, 0.07 + near * 0.16, 620 + near * 900);
      this.burst(at, 2600, 0.03, 0.05 + near * 0.12, this.effects, 6);
    });
  }
  // A ball in the air, and a ball landing.
  whoosh() {
    this.now((at) => {
      this.burst(at, 700, 0.4, 0.7, this.effects, 0.9);
      this.burst(at + 0.05, 1500, 0.3, 0.35, this.effects, 1.2);
    });
  }
  thud(power = 1) {
    this.now((at) => {
      this.drum(at, 80, 0.8 * power, this.effects);
      this.burst(at, 900, 0.07, 0.7 * power, this.effects, 0.8);
    });
  }
  // The ball in the net: a stretch, and the ropes shaking.
  net() {
    this.now((at) => {
      this.drum(at, 70, 0.9, this.effects);
      this.burst(at, 2300, 0.38, 1, this.effects, 0.7);
      this.burst(at + 0.08, 4800, 0.3, 0.5, this.effects, 0.9);
    });
  }

  ruler() {
    this.now((at) => {
      this.wood(at, 0.4, 1250);
      this.wood(at + 0.05, 0.25, 1500);
      this.burst(at, 5000, 0.12, 0.12, this.effects, 0.7);
    });
  }

  // A player takes their place on the page.
  place() {
    this.now((at) => {
      this.wood(at, 0.3, 520);
      this.wood(at + 0.07, 0.2, 780);
    });
  }

  // Ticks along the ruler, getting higher as the ball gets further.
  tick(along: number) {
    this.now((at) => this.wood(at, 0.16, 1500 + along * 130));
  }

  // The referee. "end" is three blasts, for full time.
  whistle(kind: "short" | "long" | "end") {
    this.now((at) => {
      const seconds = this.moment(`whistle-${kind}`, LOUDNESS.whistle, this.effects);
      this.around.gain.setTargetAtTime(UNDER.whistle, at, 0.015);
      this.around.gain.setTargetAtTime(1, at + seconds * 0.8, 0.25);
    });
  }

  // The stadium after a goal. It starts with a shout, and rolls on for a long time.
  roar() {
    this.moment("goal", 1);
    this.moment(this.either("roar-1", "roar-2"), 1);
  }
  cheer(loudness = 1) {
    this.moment("cheer", loudness);
  }
  groan() {
    this.moment("groan", 0.8);
  }
  gasp() {
    this.moment(this.either("ooh-1", "ooh-2"), 0.9);
  }

  private either(...names: Recording[]) {
    return names[Math.floor(Math.random() * names.length)];
  }

  // --- What they are made of ---

  private now(perform: (at: number) => void) {
    if (this.ctx?.state === "running") perform(this.ctx.currentTime + 0.005);
  }

  // Plays a recording, and says how long it is. A little faster or slower every time.
  private moment(name: Recording, loudness: number, to: AudioNode = this.crowdBus) {
    const buffer = this.recordings[name];
    if (!buffer || this.ctx?.state !== "running") return 0;
    this.play(buffer, loudness, to, to === this.crowdBus ? 0.97 + Math.random() * 0.06 : 1);
    return buffer.duration;
  }

  private play(buffer: AudioBuffer, loudness: number, to: AudioNode, speed = 1, at = this.ctx!.currentTime) {
    const source = this.ctx!.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    this.fade(at, loudness, buffer.duration / speed + 1, to, source, false);
    source.start(at);
  }

  private fade(at: number, loudness: number, seconds: number, to: AudioNode, from: AudioNode, falling = true) {
    const volume = this.ctx!.createGain();
    volume.gain.setValueAtTime(loudness, at);
    if (falling) volume.gain.exponentialRampToValueAtTime(0.0008, at + seconds);
    from.connect(volume).connect(to);
  }

  private tone(at: number, type: OscillatorType, from: number, to: number, slide: number, seconds: number) {
    const source = this.ctx!.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(from, at);
    source.frequency.exponentialRampToValueAtTime(to, at + slide);
    source.start(at);
    source.stop(at + seconds);
    return source;
  }

  private drum(at: number, pitch: number, loudness: number, to: AudioNode) {
    this.fade(at, loudness, 0.3, to, this.tone(at, "sine", pitch * 2.6, pitch * 0.75, 0.09, 0.3));
  }

  private pluck(at: number, pitch: number, loudness: number) {
    const filter = this.ctx!.createBiquadFilter();
    filter.frequency.setValueAtTime(900, at);
    filter.frequency.exponentialRampToValueAtTime(160, at + 0.2);
    this.tone(at, "sawtooth", pitch, pitch, 0.01, 0.24).connect(filter);
    this.fade(at, loudness, 0.24, this.musicBus, filter);
  }

  private wood(at: number, loudness: number, pitch = 900) {
    this.fade(at, loudness, 0.06, this.effects, this.tone(at, "triangle", pitch * 1.4, pitch, 0.02, 0.07));
    this.burst(at, pitch * 2.5, 0.02, loudness * 0.6, this.effects, 1);
  }

  private burst(at: number, frequency: number, seconds: number, loudness: number, to: AudioNode, sharp: number) {
    const source = this.ctx!.createBufferSource();
    source.buffer = this.hiss;
    const filter = this.ctx!.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency;
    filter.Q.value = sharp;
    source.connect(filter);
    this.fade(at, loudness, seconds, to, filter);
    source.start(at, Math.random());
    source.stop(at + seconds);
  }
}
