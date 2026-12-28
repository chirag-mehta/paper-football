// A crowd made from scratch. Every voice is a buzz (the vocal cords) pushed through
// three filters (the shape of the mouth). Sixty of them together sound like a stand.

type Vowel = [number, number, number]; // the three frequencies that make a mouth shape
const AH: Vowel = [760, 1200, 2550];
const AY: Vowel = [560, 1750, 2500];
const EE: Vowel = [300, 2250, 3000];
const OH: Vowel = [470, 860, 2450];
const OOH: Vowel = [340, 760, 2300];
const AW: Vowel = [610, 930, 2500];

type Shout = {
  start: number;
  length: number;
  pitch: number[]; // the notes it slides through
  mouth: Vowel;
  loudness: number;
  attack?: number;
};

const between = (low: number, high: number) => low + Math.random() * (high - low);
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

function shout(ctx: BaseAudioContext, { start, length, pitch, mouth, loudness, attack = 0.12 }: Shout) {
  const cords = ctx.createOscillator();
  cords.type = "sawtooth";
  cords.frequency.setValueAtTime(pitch[0], start);
  pitch.slice(1).forEach((note, i) => {
    cords.frequency.linearRampToValueAtTime(note, start + (length * (i + 1)) / (pitch.length - 1));
  });
  const wobble = ctx.createOscillator(); // nobody holds a perfectly steady note
  const wobbleSize = ctx.createGain();
  wobble.frequency.value = between(4, 7);
  wobbleSize.gain.value = pitch[0] * between(0.008, 0.025);
  wobble.connect(wobbleSize).connect(cords.frequency);

  const volume = ctx.createGain();
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(loudness, start + attack);
  volume.gain.setValueAtTime(loudness, start + Math.max(attack, length * 0.55));
  volume.gain.linearRampToValueAtTime(0, start + length);
  const place = ctx.createStereoPanner();
  place.pan.value = between(-0.9, 0.9);
  volume.connect(place).connect(ctx.destination);

  const person = between(0.9, 1.15); // everyone's mouth is a slightly different size
  mouth.forEach((frequency, i) => {
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = frequency * person;
    filter.Q.value = 7 + i * 2;
    const level = ctx.createGain();
    level.gain.value = [1, 0.6, 0.3][i];
    cords.connect(filter).connect(level).connect(volume);
  });
  for (const source of [cords, wobble]) {
    source.start(start);
    source.stop(start + length);
  }
}

export function noise(ctx: BaseAudioContext, seconds: number) {
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return buffer;
}

// The air of a full stadium: breath and distance, under the voices.
function rush(ctx: BaseAudioContext, levels: [number, number][], frequency: number) {
  const source = ctx.createBufferSource();
  source.buffer = noise(ctx, 3);
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  filter.Q.value = 0.6;
  const volume = ctx.createGain();
  volume.gain.setValueAtTime(0, 0);
  for (const [time, level] of levels) volume.gain.linearRampToValueAtTime(level, time);
  source.connect(filter).connect(volume).connect(ctx.destination);
  source.start();
}

function claps(ctx: BaseAudioContext, count: number, from: number, to: number) {
  const smack = noise(ctx, 0.05);
  for (let i = 0; i < count; i++) {
    const start = from + (to - from) * Math.random() ** 1.3; // most of them early
    const source = ctx.createBufferSource();
    source.buffer = smack;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = between(900, 2200);
    filter.Q.value = 1.5;
    const volume = ctx.createGain();
    volume.gain.setValueAtTime(between(0.1, 0.35), start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.045);
    const place = ctx.createStereoPanner();
    place.pan.value = between(-1, 1);
    source.connect(filter).connect(volume).connect(place).connect(ctx.destination);
    source.start(start);
  }
}

// Work a sound out ahead of time, then set its loudest moment to a known level.
async function record(seconds: number, perform: (ctx: OfflineAudioContext) => void) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * 44100), 44100);
  perform(ctx);
  const buffer = await ctx.startRendering();
  let loudest = 0;
  for (let c = 0; c < 2; c++) for (const s of buffer.getChannelData(c)) loudest = Math.max(loudest, Math.abs(s));
  for (let c = 0; c < 2; c++) {
    const samples = buffer.getChannelData(c);
    for (let i = 0; i < samples.length; i++) samples[i] *= 0.9 / loudest;
  }
  return buffer;
}

// Blend the end of a sound into its start, so it can repeat without a click.
function loopable(buffer: AudioBuffer, overlap: number) {
  const extra = Math.floor(overlap * buffer.sampleRate);
  const length = buffer.length - extra;
  const loop = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: buffer.sampleRate });
  for (let c = 0; c < 2; c++) {
    const from = buffer.getChannelData(c);
    const to = loop.getChannelData(c);
    to.set(from.subarray(0, length));
    for (let i = 0; i < extra; i++) {
      const t = (i / extra) * (Math.PI / 2);
      to[i] = from[i] * Math.sin(t) + from[length + i] * Math.cos(t);
    }
  }
  return loop;
}

const anyone = () => (Math.random() < 0.65 ? between(150, 280) : between(280, 460));

export async function recordCrowd() {
  // One sung note at 220 Hz. Playing it faster or slower gives every other note.
  const sung = (mouth: Vowel) =>
    record(0.7, (ctx) => {
      for (let i = 0; i < 26; i++) {
        const pitch = pick([110, 220, 220, 220]) * between(0.985, 1.015);
        shout(ctx, {
          start: between(0, 0.04), length: between(0.45, 0.64), mouth, attack: 0.05,
          pitch: [pitch * 0.96, pitch, pitch], loudness: between(0.2, 0.4),
        });
      }
    });
  const [murmur, cheer, groan, ooh, applause, clap, jeer, ah, ay, ee, oh, oo] = await Promise.all([
    // Always there: people talking and calling out
    record(11, (ctx) => {
      rush(ctx, [[0.01, 0.5], [3, 0.7], [7, 0.45], [11, 0.55]], 650);
      for (let i = 0; i < 330; i++) {
        const pitch = anyone();
        shout(ctx, {
          start: between(0, 10.3), length: between(0.2, 0.65), mouth: pick([AH, AY, OH, AW]),
          pitch: [pitch, pitch * between(0.85, 1.2)], loudness: between(0.05, 0.3),
        });
      }
    }),
    // A goal: everyone goes up at once, and it takes a while to come down
    record(5, (ctx) => {
      rush(ctx, [[0.18, 1.5], [1.6, 1.2], [5, 0]], 1100);
      for (let i = 0; i < 90; i++) {
        const pitch = anyone() * 1.25;
        shout(ctx, {
          start: Math.random() ** 2 * 0.35, length: between(1.8, 4.4), mouth: pick([AH, AH, AY]),
          pitch: [pitch * 0.8, pitch * 1.15, pitch * 1.05, pitch * 0.75], loudness: between(0.15, 0.4),
        });
      }
      claps(ctx, 260, 0.6, 4.8);
    }),
    // The ball goes to waste
    record(2, (ctx) => {
      rush(ctx, [[0.1, 0.5], [2, 0]], 550);
      for (let i = 0; i < 55; i++) {
        const pitch = anyone();
        shout(ctx, {
          start: between(0, 0.18), length: between(0.9, 1.7), mouth: pick([AW, OH]),
          pitch: [pitch * 1.15, pitch, pitch * 0.62], loudness: between(0.15, 0.4),
        });
      }
    }),
    // Holding their breath while the ball travels
    record(1.8, (ctx) => {
      for (let i = 0; i < 50; i++) {
        const pitch = anyone();
        shout(ctx, {
          start: between(0, 0.3), length: between(1, 1.45), mouth: OOH, attack: 0.45,
          pitch: [pitch * 0.85, pitch * 1.3], loudness: between(0.15, 0.4),
        });
      }
    }),
    record(1.9, (ctx) => claps(ctx, 170, 0, 1.8)),
    record(0.3, (ctx) => claps(ctx, 45, 0, 0.05)), // everyone claps once, together
    // Booing and whistling, to put a kicker off
    record(5, (ctx) => {
      rush(ctx, [[0.1, 0.5], [5, 0.5]], 420);
      for (let i = 0; i < 110; i++) {
        const pitch = anyone() * 0.8;
        shout(ctx, {
          start: between(0, 3.6), length: between(0.9, 1.4), mouth: pick([OOH, OOH, OH]),
          pitch: [pitch, pitch * 0.92], loudness: between(0.15, 0.4),
        });
      }
      for (let i = 0; i < 16; i++) {
        const pitch = between(1700, 2600);
        shout(ctx, {
          start: between(0, 4.2), length: between(0.35, 0.8), mouth: [pitch, pitch * 1.02, pitch * 1.05],
          pitch: [pitch * 0.8, pitch, pitch * 0.9], loudness: between(0.02, 0.06),
        });
      }
    }),
    sung(AH), sung(AY), sung(EE), sung(OH), sung(OOH),
  ]);
  const vowels: Record<string, AudioBuffer> = { a: ah, e: ay, i: ee, y: ee, o: oh, u: oo };
  return { murmur: loopable(murmur, 1), jeer: loopable(jeer, 1), cheer, groan, ooh, applause, clap, vowels };
}
export type Crowd = Awaited<ReturnType<typeof recordCrowd>>;

// Which vowels are in a name, one for each beat of it: "Chirag" is "i", "a".
// The crowd sings these, so it sounds like they are shouting the name.
export function syllables(name: string) {
  const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").trim().split(/\s+/)[0];
  const word = plain(name);
  const silent = !/é(\s|$)/i.test(name.normalize("NFC")); // but not in "José"
  const spoken = silent && word.length > 3 ? word.replace(/([^aeiouy])e$/, "$1") : word; // the "e" in "Mike" is silent
  const found = (spoken.match(/[aeiouy]+/g) ?? ["o"]).map((vowels) => vowels[0]);
  return found.slice(0, 4);
}
