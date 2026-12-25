import { useMicVAD, utils } from "@ricky0123/vad-react";
import ortLoader from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import ortWasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { getTurn, type Message, type Setup, transcribe, type Turn } from "./api";
import Icon from "./Icon";
import Maya, { type Mood } from "./Maya";
import SelfView from "./SelfView";
import { speak } from "./speak";
import type { Camera } from "./useCamera";

const LIMIT_MS = 120_000;

// "extra" lines are shown, but not sent to the server again.
type Line = Message & { extra?: boolean };

// A recording that could not become text yet. "send" is false if it was cut off by a button.
type Recording = { audio: Blob; send: boolean };

type Props = {
  setup: Setup;
  greeting: Turn;
  camera: Camera;
  pauseSeconds: number;
  onLeave: () => void;
};

export default function Call({ setup, greeting, camera, pauseSeconds, onLeave }: Props) {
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
  const [captions, setCaptions] = useState(true);
  const [seconds, setSeconds] = useState(0);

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

  // After Maya's goodbye the call closes by itself, so turn the camera off too.
  const closed = over && !speaking;
  useEffect(() => {
    if (closed) camera.stop();
  }, [closed]);

  useEffect(() => {
    if (over) return;
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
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
  else if (busy) status = "Maya is thinking";
  else if (muted) status = "You are muted";
  else if (typing) status = "Typing, microphone off";
  else if (listening && vad.listening) status = "Maya is listening";

  let mood: Mood = "idle";
  if (speaking) mood = "speaking";
  else if (busy) mood = "thinking";
  else if (status === "Maya is listening") mood = "listening";

  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  const transcript = (
    <div className="transcript">
      {lines.map((line, i) => (
        <p key={i} className={line.role}>
          <b>{line.role === "maya" ? "Maya" : "You"}</b>
          {line.text}
        </p>
      ))}
      <div ref={bottom} />
    </div>
  );

  if (closed) {
    return (
      <main className="ended">
        <h1>{turn.done ? "Interview finished" : "You left the call"}</h1>
        <p className="lead">The call lasted {clock}.</p>
        <button className="join" onClick={onLeave}>New interview</button>
        <h2>Transcript</h2>
        {transcript}
      </main>
    );
  }

  return (
    <main className="meeting">
      <header>
        <h1>Interview with Maya</h1>
        <span>{turn.question_number === 0 ? "Say hello" : `Question ${turn.question_number} of ${setup.total_questions}`}</span>
        <span className="clock">{clock}</span>
      </header>

      <div className="room">
        <section className="stage" aria-label="Video call">
          <Maya mood={mood} />
          <span className="name">Maya, AI interviewer</span>
          <p className={`status ${mood}`} role="status">{status}</p>

          <div className={listening && vad.userSpeaking ? "self talking" : "self"}>
            <SelfView stream={camera.stream} />
            <span className="name">
              You
              {!listening && <Icon name="mic" off />}
            </span>
          </div>

          {captions && (
            <p className="caption" aria-live="polite">
              {busy && draft ? <><b>You</b>{draft}</> : <><b>Maya</b>{lines[lines.length - 1].text}</>}
            </p>
          )}
        </section>

        {typing && (
          <aside aria-label="Transcript and typing">
            {transcript}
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
              <button className="join" disabled={busy || !draft.trim()}>Send answer</button>
            </form>
          </aside>
        )}
      </div>

      <div className="messages">
        {notice && <p role="status">{notice}</p>}
        {camera.error && <p role="alert">{camera.error}</p>}
        {error && <p role="alert">{error}</p>}
        {!typing && draft && !busy && <p>Your words so far: {draft}</p>}
        {failed && (
          <button disabled={busy} onClick={() => handleRecording(failed)}>Try recording again</button>
        )}
      </div>

      <nav className="controls" aria-label="Call controls">
        <button className={muted ? "off" : ""} disabled={typing} onClick={() => setMuted(!muted)}>
          <Icon name="mic" off={muted || typing} />
          {muted ? "Unmute" : "Mute"}
        </button>
        <button
          className={camera.stream ? "" : "off"}
          onClick={() => (camera.stream ? camera.stop() : camera.start())}
        >
          <Icon name="camera" off={!camera.stream} />
          {camera.stream ? "Stop video" : "Start video"}
        </button>
        <button aria-pressed={captions} onClick={() => setCaptions(!captions)}>
          <Icon name="captions" off={!captions} />
          Captions
        </button>
        <button disabled={busy} onClick={() => say(lines[lines.length - 1].text)}>
          <Icon name="repeat" />
          Repeat
        </button>
        <button
          aria-pressed={typing}
          disabled={typing && (busy || micFailed || failed !== null)}
          onClick={() => {
            setTyping(!typing);
            if (typing) setError("");
          }}
        >
          <Icon name="chat" />
          {typing ? "Speak" : "Type"}
        </button>
        <button className="leave" onClick={endCall}>
          <Icon name="phone" />
          Leave
        </button>
      </nav>
    </main>
  );
}
