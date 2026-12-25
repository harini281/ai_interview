import { type FormEvent, useState } from "react";
import { getPlan, getTurn, type Setup, type Turn } from "./api";
import Call from "./Call";
import Drawing from "./Drawing";
import Icon from "./Icon";
import Notes, { type Material } from "./Notes";
import SelfView from "./SelfView";
import { prepareVoice } from "./speak";
import { PEOPLE, type PersonId } from "./people";
import Practice from "./Practice";
import Progress from "./Progress";
import { loadNotes, saveNotes } from "./store";
import { useCamera } from "./useCamera";

const TYPES = [
  "AI/ML internship",
  "HR and behavioural",
  "Software engineering internship",
  "Everyday English conversation",
];

const noLips = { current: null };

export default function App() {
  const [setup, setSetup] = useState<Setup>({
    interviewer: "maya",
    interview_type: TYPES[0],
    about: "",
    ...loadNotes(),
    total_questions: 5,
  });
  const [material, setMaterial] = useState<Material>({ cv: "", job: "" });
  const [preparing, setPreparing] = useState(false);
  const [pauseSeconds, setPauseSeconds] = useState(1.5);
  const [greeting, setGreeting] = useState<Turn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [practising, setPractising] = useState(false);
  const camera = useCamera();
  const name = PEOPLE[setup.interviewer].name;

  function setNotes(facts: string[], topics: string[]) {
    saveNotes({ facts, topics });
    setSetup((now) => ({ ...now, facts, topics }));
  }

  async function prepare(): Promise<Setup> {
    if (`${material.cv} ${material.job}`.trim().split(/\s+/).length < 10) {
      throw new Error("Add more of your CV or the job advert, or empty both boxes.");
    }
    setPreparing(true);
    try {
      const notes = await getPlan(setup.interview_type, material.cv.trim(), material.job.trim());
      setNotes(notes.facts, notes.topics);
      setMaterial({ cv: "", job: "" }); // the short notes are enough from now on
      return { ...setup, ...notes };
    } finally {
      setPreparing(false);
    }
  }

  async function join(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    prepareVoice(setup.interviewer); // browsers allow sound only after a click
    try {
      // A CV or advert that is not prepared yet must not be forgotten.
      const ready = material.cv.trim() || material.job.trim() ? await prepare() : setup;
      // Show "Calling..." for a moment, even when the server answers at once.
      const [turn] = await Promise.all([
        getTurn(ready, []).then(async (greeting) => {
          await prepareVoice(setup.interviewer, greeting.reply);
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

  if (practising) return <Practice onLeave={() => setPractising(false)} />;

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
        <p className="lead">{name} is waiting to meet you.</p>
        <form onSubmit={join}>
          <fieldset className="people">
            <legend>Your interviewer</legend>
            {(Object.keys(PEOPLE) as PersonId[]).map((id) => (
              <label key={id} className={setup.interviewer === id ? "chosen" : ""}>
                <input
                  type="radio"
                  name="interviewer"
                  checked={setup.interviewer === id}
                  onChange={() => setSetup({ ...setup, interviewer: id })}
                />
                <span className="portrait">
                  {PEOPLE[id].photo ? <img src={PEOPLE[id].photo!.src} alt="" /> : <Drawing mood="idle" lips={noLips} />}
                </span>
                {PEOPLE[id].name}
                <small>{PEOPLE[id].about}</small>
              </label>
            ))}
          </fieldset>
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
          <Notes
            material={material}
            onMaterial={setMaterial}
            facts={setup.facts}
            topics={setup.topics}
            onNotes={setNotes}
            preparing={preparing}
            onPrepare={() => {
              setError("");
              prepare().catch((e: Error) => setError(e.message));
            }}
          />
          <p className="privacy">
            Your microphone starts after the greeting. When you speak, the audio is sent to Groq to
            become text. This app does not save recordings. Your video stays on this page and is
            never sent. To keep the microphone off, press Type
            during the greeting. Your scores are saved only in this browser.
          </p>
          <button className="join" disabled={busy || preparing}>{preparing ? "Preparing your questions..." : busy ? `Calling ${name}...` : "Join call"}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <Progress onPractise={() => setPractising(true)} />
    </main>
  );
}
