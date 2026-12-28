// Real sounds of real crowds, and a real whistle. The commentator is in voice.ts. See public/sounds/CREDITS.md.

const LOOPS = { murmur: 3, "singing-1": 2.5, "singing-2": 3, jeer: 2, clapping: 0.5 }; // seconds to blend the ends together
const NAMES = [
  "murmur", "singing-1", "singing-2", "jeer", "clapping",
  "roar-1", "roar-2", "goal", "cheer", "ooh-1", "ooh-2", "groan",
  "whistle-short", "whistle-long", "whistle-end",
] as const;
export type Recording = (typeof NAMES)[number];
export type Loop = keyof typeof LOOPS;
export type Recordings = Record<Recording, AudioBuffer>;

// Fetching starts with the page, so everything is ready by kick-off. If a file is missing the
// match goes on without it.
const files = NAMES.map(async (name) => {
  const answer = await fetch(`${import.meta.env.BASE_URL}sounds/${name}.mp3`);
  if (!answer.ok) throw new Error(`No sound called ${name}`);
  return answer.arrayBuffer();
});
for (const file of files) file.catch(() => {}); // dealt with when it is needed

export async function loadRecordings(ctx: BaseAudioContext) {
  const loaded: Partial<Recordings> = {};
  await Promise.all(
    NAMES.map(async (name, i) => {
      try {
        const buffer = await ctx.decodeAudioData(await files[i]);
        loaded[name] = name in LOOPS ? loopable(buffer, LOOPS[name as Loop]) : buffer;
      } catch (problem) {
        console.warn(problem);
      }
    }),
  );
  return loaded;
}

// Blend the end of a sound into its start, so it can repeat without a click.
function loopable(buffer: AudioBuffer, overlap: number) {
  const extra = Math.floor(overlap * buffer.sampleRate);
  const length = buffer.length - extra;
  const { numberOfChannels, sampleRate } = buffer;
  const loop = new AudioBuffer({ length, numberOfChannels, sampleRate });
  for (let c = 0; c < numberOfChannels; c++) {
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

export function noise(ctx: BaseAudioContext, seconds: number) {
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return buffer;
}
