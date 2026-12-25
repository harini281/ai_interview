import { type FormEvent, useState } from "react";
import { getTurn, type Setup, type Turn } from "./api";
import Call from "./Call";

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
  const [pauseSeconds, setPauseSeconds] = useState(2.5);
  const [greeting, setGreeting] = useState<Turn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function join(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      setGreeting(await getTurn(setup, []));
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
        pauseSeconds={pauseSeconds}
        onLeave={() => setGreeting(null)}
      />
    );
  }

  return (
    <main>
      <h1>AI interview coach</h1>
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
            {[1.5, 2, 2.5, 3, 4, 5].map((n) => <option key={n} value={n}>{n} seconds</option>)}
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
          become text. This app does not save recordings. To keep the microphone off, press Type
          instead while Maya is greeting you.
        </p>
        <button disabled={busy}>Join call</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}
