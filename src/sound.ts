import type { Team } from "./rules";
import { type Crowd, noise, recordCrowd, syllables } from "./voices";

// Every sound in the game. Nothing is a recording: it is all worked out by the browser.

// --- How loud each part is, from 0 to 1 ---
const LOUDNESS = { crowd: 0.95, music: 0.65, effects: 0.95 };
const WHISTLE = 0.6;

// --- The music: 16 steps to a bar ---
const BEATS_PER_MINUTE = { start: 112, perGoal: 2.5 }; // a close match gets faster and faster
const KICK = "x..x....x.x.....";
const CLAP = "....x.......x.x.";
const HAT = "..x...x...x...x.";
// Steps up from A, one number per half note. "." is a rest.
const BASS = [0, 0, -4, -4, 3, 3, -2, -2]; // one for each half bar, over four bars
type Song = [number, number][]; // [step, note]
const STEPS = 64; // four bars
// Each side has its own song.
const SONGS: Record<Team, Song> = {
  1: [[0, 0], [4, 3], [8, 5], [12, 3], [16, 0], [22, 0], [24, 3], [32, 7], [36, 5], [40, 3], [44, 5], [48, 3], [54, 2], [56, 0]],
  2: [[0, 7], [3, 7], [6, 5], [8, 3], [12, 0], [16, 3], [19, 3], [22, 5], [24, 3], [32, 7], [35, 7], [38, 10], [40, 7], [44, 5], [48, 3], [54, 0], [56, 0]],
};
export type Mood = "menu" | "placing" | "playing" | "goal" | "won";
const MOODS: Record<Mood, { music: number; crowd: number; chant: boolean }> = {
  menu: { music: 0.75, crowd: 0.1, chant: false },
  placing: { music: 0.55, crowd: 0.25, chant: false },
  playing: { music: 0.4, crowd: 0.5, chant: true },
  goal: { music: 1, crowd: 0.9, chant: true },
  won: { music: 1, crowd: 0.7, chant: true },
};

export class Sound {
  private ctx: AudioContext | null = null; // browsers only allow sound after a click or key press
  private master!: GainNode;
  private crowdBus!: GainNode;
  private crowdTone!: BiquadFilterNode;
  private musicBus!: GainNode;
  private musicTone!: BiquadFilterNode;
  private effects!: GainNode;
  private around!: GainNode; // the crowd and the music, which make way for the whistle
  private scribbling!: GainNode;
  private hiss!: AudioBuffer;
  private crowd: Crowd | null = null;
  private recording = recordCrowd(); // starts at once, so it is ready by kick-off
  private jeering!: GainNode;
  private singers: Team | null = null;
  private names: Record<Team, string[]> = { 1: ["o"], 2: ["o"] };
  private tempo = BEATS_PER_MINUTE.start;
  clapping = false; // everyone together, to get behind a player who is taking their time
  private murmur: AudioBufferSourceNode | null = null;
  private mood: Mood = "menu";
  private strain = 0;
  private nextRoll = 0;
  private nextBeat = 0;
  heart = 0; // how hard a heart is beating, from 0 to 1. For moments that matter
  private step = 0;
  private stepTime = 0;
  muted = localStorage.getItem("muted") === "yes";

  // Call this from a click or a key press.
  wake() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    const gain = (value: number, to: AudioNode) => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    };
    const tone = (to: AudioNode, frequency: number) => {
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = frequency;
      filter.connect(to);
      return filter;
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
    this.crowdTone = tone(gain(LOUDNESS.crowd, this.around), 1200);
    this.crowdBus = gain(0, this.crowdTone);
    this.musicTone = tone(gain(LOUDNESS.music, this.around), 12000);
    this.musicBus = gain(0, this.musicTone);
    this.jeering = gain(0, this.around);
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

    this.stepTime = ctx.currentTime + 0.1;
    this.setMood(this.mood);
    this.recording.then((crowd) => {
      this.crowd = crowd;
      this.murmur = ctx.createBufferSource();
      this.murmur.buffer = crowd.murmur;
      this.murmur.loop = true;
      this.murmur.connect(this.crowdBus);
      this.murmur.start();
      const jeer = ctx.createBufferSource();
      jeer.buffer = crowd.jeer;
      jeer.loop = true;
      jeer.connect(this.jeering);
      jeer.start();
    });
    document.addEventListener("visibilitychange", () => (document.hidden ? ctx.suspend() : ctx.resume()));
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

  // Who is playing, and how many goals there have been.
  follow(names: Record<Team, string>, goals: number) {
    this.names = { 1: syllables(names[1]), 2: syllables(names[2]) };
    this.tempo = BEATS_PER_MINUTE.start + BEATS_PER_MINUTE.perGoal * goals;
  }

  // Whose fans are singing. They start from the top of their song.
  sing(team: Team | null) {
    if (team === this.singers) return;
    this.singers = team;
    this.step = 0;
  }

  // Beats of music played so far, for anything that should move in time with it.
  get beats() {
    if (!this.ctx) return performance.now() / 520;
    return this.played - ((this.stepTime - this.ctx.currentTime) * this.tempo) / 60;
  }
  private played = 0;

  // The finger pressing down. The music sinks away, the crowd rises, a drum rolls faster and
  // faster, and the other team's fans boo.
  tension(strain: number) {
    if (strain === this.strain) return;
    this.strain = strain;
    this.settle(0.06);
  }

  private settle(seconds: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const { music, crowd } = MOODS[this.mood];
    const { strain } = this;
    const ease = (value: AudioParam, target: number) => value.setTargetAtTime(target, now, seconds);
    ease(this.musicBus.gain, music * (1 - strain * 0.6));
    ease(this.musicTone.frequency, 12000 * (1 - strain) ** 3 + 260);
    ease(this.crowdBus.gain, crowd + strain * 0.6);
    ease(this.crowdTone.frequency, (this.mood === "goal" ? 6000 : 1500) + strain * 3500);
    ease(this.jeering.gain, strain * 0.35);
    if (this.murmur) ease(this.murmur.playbackRate, 1 + strain * 0.18);
  }

  // Every frame. Notes are planned a little ahead, because frames are far too uneven to keep time.
  update(drawing: boolean) {
    const { ctx } = this;
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    this.scribbling.gain.setTargetAtTime(drawing ? 0.1 + 0.07 * Math.sin(now * 31) : 0, now, 0.015);

    if (this.stepTime < now - 0.3) this.stepTime = now; // we were asleep
    while (this.stepTime < now + 0.15) {
      this.playStep(this.step, this.stepTime);
      this.step = (this.step + 1) % (STEPS * 2);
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
    const beat = step % 16;
    if (KICK[beat] === "x") this.drum(at, 62, 0.9, this.musicBus);
    if (CLAP[beat] === "x") this.burst(at, 1500, 0.13, 0.5, this.musicBus, 1);
    if (HAT[beat] === "x") this.burst(at, 8000, 0.04, 0.13, this.musicBus, 1);
    const note = BASS[Math.floor((step % STEPS) / 8)];
    if (beat % 4 !== 2) this.pluck(at, 55 * 2 ** (note / 12), beat % 8 === 0 ? 0.42 : 0.25);

    const { crowd, singers } = this;
    if (!crowd) return;
    if (this.clapping && beat % 4 === 0) this.play(crowd.clap, 0.8, this.effects, 1, at);
    if (!singers || !MOODS[this.mood].chant || this.clapping) return;
    const loudness = 0.7;
    const bar = Math.floor(step / 16);

    // Four bars of their song, two bars of the player's name with claps, then two bars to breathe.
    if (bar < 4) {
      for (const [when, note] of SONGS[singers]) {
        if (when === step) this.play(crowd.vowels.o, loudness, this.musicBus, 2 ** (note / 12), at);
      }
    } else if (bar < 6 || this.mood === "goal" || this.mood === "won") {
      const name = this.names[singers];
      const gap = name.length > 2 ? 2 : 4;
      const last = (name.length - 1) * gap;
      if (beat <= last && beat % gap === 0) this.syllable(name[beat / gap], beat === last ? 3 : 5, loudness * 1.2, at);
      if (beat === 10 || beat === 12 || beat === 14) this.play(crowd.clap, loudness * 0.8, this.musicBus, 1, at);
    }
  }

  private syllable(vowel: string, note: number, loudness: number, at: number) {
    this.burst(at, 3200, 0.04, loudness * 0.3, this.musicBus, 0.7); // the consonant
    this.play(this.crowd!.vowels[vowel], loudness, this.musicBus, 2 ** (note / 12), at + 0.02);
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

  // A pea whistle: two notes that clash, chopped up by the pea rattling inside.
  whistle(...blasts: number[]) {
    this.now((at) => {
      const { ctx } = this;
      const seconds = blasts.reduce((sum, length) => sum + length + 0.09, 0);
      this.around.gain.setTargetAtTime(0.3, at, 0.015);
      this.around.gain.setTargetAtTime(1, at + seconds, 0.25);
      for (const length of blasts) {
        const volume = ctx!.createGain();
        volume.gain.setValueAtTime(0, at);
        volume.gain.linearRampToValueAtTime(WHISTLE, at + 0.015);
        volume.gain.setValueAtTime(WHISTLE, at + length - 0.04);
        volume.gain.linearRampToValueAtTime(0, at + length);
        volume.connect(this.effects);
        const chop = ctx!.createGain();
        chop.gain.value = 0.6;
        chop.connect(volume);
        const pea = ctx!.createOscillator();
        const peaSize = ctx!.createGain();
        pea.frequency.value = 34;
        peaSize.gain.value = 0.4;
        pea.connect(peaSize).connect(chop.gain);
        const notes = [2350, 2790].map((frequency) => {
          const note = ctx!.createOscillator();
          note.type = "triangle";
          note.frequency.setValueAtTime(frequency * 0.93, at);
          note.frequency.linearRampToValueAtTime(frequency, at + 0.04);
          note.connect(chop);
          return note;
        });
        for (const source of [pea, ...notes]) {
          source.start(at);
          source.stop(at + length);
        }
        this.burst(at, 3000, length, 0.05, this.effects, 2);
        at += length + 0.09;
      }
    });
  }

  cheer(loudness = 1) {
    if (this.crowd) this.play(this.crowd.cheer, loudness, this.around);
  }
  groan() {
    if (this.crowd) this.play(this.crowd.groan, 0.5, this.around);
  }
  gasp() {
    if (this.crowd) this.play(this.crowd.ooh, 0.4, this.around);
  }
  applaud() {
    if (this.crowd) this.play(this.crowd.applause, 0.5, this.around);
  }
  // What a crowd shouts when its team keeps passing and nobody can get the ball.
  ole() {
    const { crowd } = this;
    if (!crowd) return;
    this.now((at) => {
      this.play(crowd.vowels.o, 1, this.effects, 1, at);
      this.play(crowd.vowels.e, 1.2, this.effects, 1.26, at + 0.24);
      this.play(crowd.vowels.e, 0.7, this.effects, 1.19, at + 0.5);
    });
  }

  // --- What they are made of ---

  private now(perform: (at: number) => void) {
    if (this.ctx?.state === "running") perform(this.ctx.currentTime + 0.005);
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
