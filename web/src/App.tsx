import { type FormEvent, useState } from "react";
import { getTurn, type Setup, type Turn } from "./api";
import Call from "./Call";
import Icon from "./Icon";
import SelfView from "./SelfView";
import { prepareVoice } from "./speak";
import { useCamera } from "./useCamera";

const TYPES = [
  "AI/ML internship",
  "HR and behavioural",
  "Software engineering internship",
  "Everyday English conversation",
];

export default function App() {
  const [setup, setSetup] = useState<Setup>({
    interview_type: TYPES[0],
    about: "",
    total_questions: 5,
  });
  const [pauseSeconds, setPauseSeconds] = useState(1.5);
  const [greeting, setGreeting] = useState<Turn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const camera = useCamera();

  async function join(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    prepareVoice(); // browsers allow sound only after a click
    try {
      // Show "Calling Maya" for a moment, even when the server answers at once.
      const [turn] = await Promise.all([
        getTurn(setup, []).then(async (greeting) => {
          await prepareVoice(greeting.reply);
          return greeting;
        }),
        new Promise((done) => setTimeout(done, 1500)),
      ]);
      setGreeting(turn);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (greeting) {
    return (
      <Call
        setup={setup}
        greeting={greeting}
        camera={camera}
        pauseSeconds={pauseSeconds}
        onLeave={() => setGreeting(null)}
      />
    );
  }

  return (
    <main className="lobby">
      <section className="preview" aria-label="Camera preview">
        <div className="self">
          <SelfView stream={camera.stream} />
        </div>
        <button
          className="camera-switch"
          onClick={() => (camera.stream ? camera.stop() : camera.start())}
        >
          <Icon name="camera" off={!camera.stream} />
          {camera.stream ? "Turn camera off" : "Turn camera on"}
        </button>
        {camera.error && <p className="error" role="alert">{camera.error}</p>}
      </section>
      <section>
        <h1>Ready for your interview?</h1>
        <p className="lead">Maya is waiting to meet you.</p>
        <form onSubmit={join}>
          <label>
            Interview type
            <select
              value={setup.interview_type}
              onChange={(e) => setSetup({ ...setup, interview_type: e.target.value })}
            >
              {TYPES.map((type) => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label>
            Questions
            <select
              value={setup.total_questions}
              onChange={(e) => setSetup({ ...setup, total_questions: Number(e.target.value) })}
            >
              {[1, 3, 5, 8].map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
          <label>
            Send my answer after I am quiet for
            <select value={pauseSeconds} onChange={(e) => setPauseSeconds(Number(e.target.value))}>
              {[1, 1.5, 2, 2.5, 3, 4, 5].map((n) => <option key={n} value={n}>{n} seconds</option>)}
            </select>
          </label>
          <label>
            About you
            <textarea
              rows={3}
              maxLength={1500}
              placeholder="Your studies, projects and the job you want"
              value={setup.about}
              onChange={(e) => setSetup({ ...setup, about: e.target.value })}
            />
          </label>
          <p className="privacy">
            Your microphone starts after Maya's greeting. When you speak, the audio is sent to Groq to
            become text. This app does not save recordings. Your video stays on this page and is
            never sent. To keep the microphone off, press Type
            while Maya is greeting you.
          </p>
          <button className="join" disabled={busy}>{busy ? "Calling Maya..." : "Join call"}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    </main>
  );
}
