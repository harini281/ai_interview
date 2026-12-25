// The interviewer's voice. First choice: a human voice from our server. Backup: the browser's own voice.
import { getVoice } from "./api";
import type { PersonId } from "./people";

const MAX_CHARACTERS = 200; // the server accepts this much text at a time
const synth: SpeechSynthesis | undefined = window.speechSynthesis;
synth?.getVoices(); // Some browsers load voices slowly, so ask for them early.

let context: AudioContext | null = null;
let humanVoice = true; // false after a failure, so nobody changes voice in every sentence
let person: PersonId = "maya";
const made = new Map<string, Promise<AudioBuffer>>(); // Repeat must not use the Groq limit again

function audioContext(): AudioContext {
  context ??= new AudioContext();
  return context;
}

/** Split a reply at sentence ends, so the first part can play while the next is being made. */
export function splitText(text: string): string[] {
  const parts: string[] = [];
  for (const sentence of text.match(/[^.!?]+[.!?]*["'\u201d\u2019]?\s*/g) ?? [text]) {
    let rest = sentence.trim();
    while (rest.length > MAX_CHARACTERS) {
      const space = rest.lastIndexOf(" ", MAX_CHARACTERS);
      const cut = space > 0 ? space : MAX_CHARACTERS;
      parts.push(rest.slice(0, cut));
      rest = rest.slice(cut).trim();
    }
    const last = parts[parts.length - 1];
    // Every part is one Groq request, so join short sentences. The first part stays short, so
    // the voice starts quickly, but "Hi there!" alone is not worth a request.
    const room = parts.length > 1 || (last && last.length < 40) ? MAX_CHARACTERS : 0;
    if (last && last.length + rest.length < room) {
      parts[parts.length - 1] = `${last} ${rest}`;
    } else if (rest) parts.push(rest);
  }
  return parts;
}

function makeVoice(part: string): Promise<AudioBuffer> {
  const key = `${person}: ${part}`;
  let audio = made.get(key);
  if (!audio) {
    audio = getVoice(part, person).then((data) => audioContext().decodeAudioData(data));
    audio.catch(() => made.delete(key));
    made.set(key, audio);
  }
  return audio;
}

/** Call this from a click. With text, it also makes that voice early, so the call starts at once. */
export async function prepareVoice(who: PersonId, text?: string): Promise<void> {
  person = who;
  if (!text) {
    humanVoice = true; // a new call may try the human voice again
    audioContext().resume().catch(() => {});
    return;
  }
  await makeVoice(splitText(text)[0]).catch(() => {});
}

/**
 * Read text aloud. Calls onEnd once: true if it worked, false if no voice worked.
 * onLips gets the loudness from 0 to 1 while the human voice plays, and null when it is not used.
 * Returns a function that stops the voice without calling onEnd.
 */
export function speak(
  text: string,
  onEnd: (worked: boolean) => void,
  onLips: (level: number | null) => void,
): () => void {
  let stopped = false;
  let stopPart = () => {};

  async function run() {
    const parts = splitText(text);
    if (humanVoice) parts.forEach((part) => makeVoice(part).catch(() => {})); // start them all now
    let index = 0;
    while (humanVoice && index < parts.length) {
      try {
        const audio = await makeVoice(parts[index]);
        if (stopped) return;
        await playAudio(audio, onLips, (stop) => (stopPart = stop));
        if (stopped) return;
        index += 1;
      } catch (error) {
        humanVoice = false;
        console.warn(`Using the browser's voice. ${(error as Error).message}`);
      }
    }
    if (stopped) return;
    onLips(null);
    if (index === parts.length) return onEnd(true);
    stopPart = speakWithBrowser(parts.slice(index).join(" "), (worked) => !stopped && onEnd(worked));
  }

  run();
  return () => {
    stopped = true;
    stopPart();
    onLips(null);
  };
}

async function playAudio(
  audio: AudioBuffer,
  onLips: (level: number) => void,
  onStart: (stop: () => void) => void,
): Promise<void> {
  const ctx = audioContext();
  if (ctx.state !== "running") await ctx.resume();
  const source = ctx.createBufferSource();
  const meter = ctx.createAnalyser();
  meter.fftSize = 512;
  source.buffer = audio;
  source.connect(meter).connect(ctx.destination);

  const samples = new Float32Array(meter.fftSize);
  let level = 0;
  let frame = 0;
  function measure() {
    meter.getFloatTimeDomainData(samples);
    const loudness = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
    level += (Math.min(1, loudness * 7) - level) * 0.5; // smooth, so the lips do not shake
    onLips(level);
    frame = requestAnimationFrame(measure);
  }

  return new Promise((resolve) => {
    let timer = 0;
    const finish = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      resolve();
    };
    timer = window.setTimeout(finish, audio.duration * 1000 + 2000); // never freeze the call
    source.onended = finish;
    onStart(() => source.stop());
    source.start();
    measure();
  });
}

function pickVoice(): SpeechSynthesisVoice | null {
  const english = synth!.getVoices().filter((voice) => voice.lang.startsWith("en"));
  // Prefer a voice on this computer. Others send the text to an online service.
  const local = english.filter((voice) => voice.localService);
  const voices = local.length ? local : english;
  const wanted = person === "arun" ? /\b(david|mark|guy|ryan|james|george|male)\b/i : /\b(zira|jenny|aria|hazel|susan|samantha|female)\b/i;
  return voices.find((voice) => wanted.test(voice.name)) ?? voices[0] ?? null;
}

function speakWithBrowser(text: string, onEnd: (worked: boolean) => void): () => void {
  if (!synth) {
    onEnd(false);
    return () => {};
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  utterance.voice = pickVoice();

  let finished = false;
  function finish(worked: boolean) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    onEnd(worked);
  }

  // Browsers sometimes never report the start or the end. These timers stop the call from freezing.
  let timer = setTimeout(() => {
    finish(false);
    synth.cancel();
  }, 8000);
  utterance.onstart = () => {
    if (finished) return;
    clearTimeout(timer);
    const slowest = 5000 + text.split(/\s+/).length * 800;
    timer = setTimeout(() => {
      finish(true);
      synth.cancel();
    }, slowest);
  };
  utterance.onend = () => finish(true);
  utterance.onerror = () => finish(false);

  synth.cancel();
  synth.speak(utterance);

  return () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    synth.cancel();
  };
}
