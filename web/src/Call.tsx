import { useMicVAD, utils } from "@ricky0123/vad-react";
import ortLoader from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import ortWasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { getTurn, type Message, type Setup, transcribe, type Turn } from "./api";
import { speak } from "./speak";

const LIMIT_MS = 120_000;

// "extra" lines are shown, but not sent to the server again.
type Line = Message & { extra?: boolean };

// A recording that could not become text yet. "send" is false if it was cut off by a button.
type Recording = { audio: Blob; send: boolean };

type Props = {
  setup: Setup;
  greeting: Turn;
  pauseSeconds: number;
  onLeave: () => void;
};

export default function Call({ setup, greeting, pauseSeconds, onLeave }: Props) {
  const [lines, setLines] = useState<Line[]>([{ role: "maya", text: greeting.reply }]);
  const [turn, setTurn] = useState(greeting);
  const [draft, setDraft] = useState("");
  const [failed, setFailed] = useState<Recording | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [speaking, setSpeaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [typing, setTyping] = useState(false);
  const [tooLong, setTooLong] = useState(false);
  const [ended, setEnded] = useState(false);
  const [micReady, setMicReady] = useState(false);
  const [micBroken, setMicBroken] = useState(false);

  const left = useRef(false); // true after End call, so late replies are ignored
  const stream = useRef<MediaStream | null>(null);
  const stopVoice = useRef(() => {});
  const limitTimer = useRef(0);
  const micQueue = useRef(Promise.resolve());
  const bottom = useRef<HTMLDivElement>(null);

  const over = ended || turn.done;

  const vad = useMicVAD({
    model: "v5",
    startOnLoad: false,
    baseAssetPath: "/vad/",
    ortConfig: (ort) => {
      ort.env.logLevel = "error";
      ort.env.wasm.wasmPaths = { mjs: ortLoader, wasm: ortWasm };
    },
    redemptionMs: pauseSeconds * 1000,
    minSpeechMs: 250, // short enough for "Yes"
    submitUserSpeechOnPause: true, // Mute in the middle of an answer must not lose it
    // Keep one microphone connection for the whole call. Asking again each time could
    // show the permission question again and cut off the first word.
    getStream: async () => stream.current!,
    resumeStream: async () => {
      stream.current!.getTracks().forEach((track) => (track.enabled = true));
      return stream.current!;
    },
    pauseStream: async (s) => s.getTracks().forEach((track) => (track.enabled = false)),
    onSpeechStart: () => {
      setNotice("");
      clearTimeout(limitTimer.current);
      limitTimer.current = window.setTimeout(() => setTooLong(true), LIMIT_MS);
    },
    onVADMisfire: () => {
      clearTimeout(limitTimer.current);
      setTooLong(false);
    },
    onSpeechEnd: (samples) => {
      clearTimeout(limitTimer.current);
      setTooLong(false);
      if (left.current) return;
      if (tooLong) setNotice("You reached the 2 minute limit, so I sent what you said so far.");
      const audio = new Blob([utils.encodeWAV(samples, 1, 16000, 1, 16)], { type: "audio/wav" });
      // If a button stopped the microphone, keep the words in the text box instead of sending.
      handleRecording({ audio, send: listening || tooLong });
    },
  });

  // The microphone may listen only when nothing else is happening.
  const micFailed = micBroken || Boolean(vad.errored);
  const wantMic =
    !over && !speaking && !busy && !muted && !typing && !tooLong && !vad.loading && !micFailed;
  const listening = wantMic && micReady;

  // Ask for the microphone the first time it is needed, and again if it was unplugged.
  useEffect(() => {
    if (wantMic && !micReady) connectMicrophone();
  }, [wantMic, micReady]);

  // Start and stop one after the other, so quick changes cannot mix.
  useEffect(() => {
    if (!listening) clearTimeout(limitTimer.current);
    micQueue.current = micQueue.current
      .then(() => (listening ? vad.start() : vad.pause()))
      .catch(() => {
        setMicBroken(true);
        typeInstead("The microphone could not start. You can type your answers.");
      });
  }, [listening]);

  useEffect(() => {
    if (vad.errored) typeInstead("Speech detection could not load. You can type your answers.");
  }, [vad.errored]);

  // Turn the microphone off completely when the interview is over.
  useEffect(() => {
    if (over) stream.current?.getTracks().forEach((track) => track.stop());
  }, [over]);

  useEffect(() => {
    left.current = false;
    say(greeting.reply);
    return () => {
      left.current = true;
      stopVoice.current();
      clearTimeout(limitTimer.current);
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lines, busy, typing, error, notice]);

  async function connectMicrophone() {
    try {
      const audio = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
      const newStream = await navigator.mediaDevices.getUserMedia({ audio });
      if (left.current) {
        newStream.getTracks().forEach((track) => track.stop());
        return;
      }
      newStream.getTracks()[0].onended = () => {
        setMicReady(false);
        typeInstead("The microphone was disconnected. You can type your answers.");
      };
      stream.current = newStream;
      setMicReady(true);
    } catch {
      typeInstead("The microphone is not available. Allow it in the browser, or type your answers.");
    }
  }

  function typeInstead(reason: string) {
    if (left.current) return;
    setTyping(true);
    setError(reason);
  }

  function say(text: string) {
    stopVoice.current();
    setSpeaking(true);
    stopVoice.current = speak(text, (worked) => {
      setSpeaking(false);
      if (!worked) setNotice("Maya's voice is not working. Please read her words here.");
    });
  }

  async function handleRecording(recording: Recording) {
    setBusy(true);
    setError("");
    let text: string;
    try {
      text = await transcribe(recording.audio);
    } catch (e) {
      if (left.current) return;
      setFailed(recording);
      setBusy(false);
      typeInstead(`${(e as Error).message} Your recording is still here. Try it again, or type your answer.`);
      return;
    }
    if (left.current) return;
    setFailed(null);
    // Join it with words that were saved earlier, for example before Mute.
    const answer = [draft.trim(), text].filter(Boolean).join(" ");
    if (text && recording.send) {
      if (failed) setTyping(false); // the retry worked, so go back to the microphone
      await sendAnswer(answer);
      return;
    }
    if (!text) setNotice("I did not hear any words. Please try again.");
    setDraft(answer);
    setBusy(false);
  }

  async function sendAnswer(text: string) {
    setBusy(true);
    setError("");
    setDraft(text); // It stays here until Maya has replied, so a failed answer is not lost.
    const answer: Line = { role: "candidate", text };
    const sent = [...lines.filter((line) => !line.extra), answer];
    try {
      const result = await getTurn(setup, sent.map(({ role, text }) => ({ role, text })));
      if (left.current) return;
      const extra = !result.keep;
      setLines([...lines, { ...answer, extra }, { role: "maya", text: result.reply, extra }]);
      setTurn(result);
      setDraft("");
      setFailed(null);
      say(result.reply);
    } catch (e) {
      typeInstead(`${(e as Error).message} Your answer is saved below.`);
    }
    if (!left.current) setBusy(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (text && !busy) sendAnswer(text);
  }

  function endCall() {
    left.current = true;
    stopVoice.current();
    setSpeaking(false);
    setBusy(false);
    setEnded(true);
  }

  let status = "Getting the microphone ready";
  if (speaking) status = "Maya is speaking";
  else if (over) status = "Call ended";
  else if (busy) status = "Maya is thinking";
  else if (muted) status = "Muted";
  else if (typing) status = "Typing, microphone off";
  else if (listening && vad.listening) status = "Listening";

  return (
    <main>
      <header>
        <h1>Interview with Maya</h1>
        <span>
          {over
            ? "Finished"
            : turn.question_number === 0
              ? "Say hello"
              : `Question ${turn.question_number} of ${setup.total_questions}`}
        </span>
      </header>

      <div className="chat" aria-live="polite">
        {lines.map((line, i) => (
          <p key={i} className={line.role}>
            <b>{line.role === "maya" ? "Maya" : "You"}</b>
            {line.text}
          </p>
        ))}
      </div>

      <p className={status === "Listening" ? "status on" : "status"} role="status">{status}</p>
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && !over && <p className="error" role="alert">{error}</p>}

      {!over && failed && (
        <button disabled={busy} onClick={() => handleRecording(failed)}>Try recording again</button>
      )}

      {!over && !typing && draft && <p className="notice">Your words so far: {draft}</p>}
      {!over && typing && (
        <form onSubmit={submit}>
          <label>
            Your answer
            <textarea
              rows={3}
              maxLength={4000}
              value={draft}
              disabled={busy}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <button disabled={busy || !draft.trim()}>Send answer</button>
        </form>
      )}

      {over ? (
        <button onClick={onLeave}>New interview</button>
      ) : (
        <div className="controls">
          <button aria-pressed={muted} disabled={typing} onClick={() => setMuted(!muted)}>
            {muted ? "Unmute" : "Mute"}
          </button>
          <button disabled={busy} onClick={() => say(lines[lines.length - 1].text)}>Repeat</button>
          {typing ? (
            <button
              disabled={busy || micFailed || failed !== null}
              onClick={() => {
                setTyping(false);
                setError("");
              }}
            >
              Use microphone
            </button>
          ) : (
            <button onClick={() => setTyping(true)}>Type instead</button>
          )}
          <button className="end" onClick={endCall}>End call</button>
        </div>
      )}
      <div ref={bottom} />
    </main>
  );
}
