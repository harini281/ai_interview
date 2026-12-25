// Maya's voice, made by the browser. It is free and does not use Groq.

const synth: SpeechSynthesis | undefined = window.speechSynthesis;
synth?.getVoices(); // Some browsers load voices slowly, so ask for them early.

function pickVoice(): SpeechSynthesisVoice | null {
  const english = synth!.getVoices().filter((voice) => voice.lang.startsWith("en"));
  // Prefer a voice on this computer. Others send the text to an online service.
  return english.find((voice) => voice.localService) ?? english[0] ?? null;
}

/**
 * Read text aloud. Calls onEnd once: true if it worked, false if the voice failed.
 * Returns a function that stops the voice without calling onEnd.
 */
export function speak(text: string, onEnd: (worked: boolean) => void): () => void {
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
