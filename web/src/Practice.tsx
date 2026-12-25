import { type FormEvent, useState } from "react";
import { countCorrect, getMistakes, TIMES_TO_FIX } from "./store";

const simple = (text: string) =>
  text.toLowerCase().replace(/\u2019/g, "'").replace(/[^\p{L}\p{N}' ]/gu, " ").replace(/\s+/g, " ").trim();

export default function Practice({ onLeave }: { onLeave: () => void }) {
  const [queue] = useState(() => getMistakes().filter((m) => m.correct < TIMES_TO_FIX).slice(0, 10));
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState("");
  const [checked, setChecked] = useState(false);
  const [right, setRight] = useState(0);

  const mistake = queue[index];
  if (!mistake) {
    return (
      <main className="ended">
        <h1>Practice finished</h1>
        <p className="lead">You got {right} of {queue.length} right. A mistake is fixed after {TIMES_TO_FIX} correct tries.</p>
        <button className="join" onClick={onLeave}>Back</button>
      </main>
    );
  }

  const same = simple(attempt) === simple(mistake.better);

  function next(correct: boolean) {
    if (correct) {
      countCorrect(mistake.id);
      setRight(right + 1);
    }
    setIndex(index + 1);
    setAttempt("");
    setChecked(false);
  }

  function check(event: FormEvent) {
    event.preventDefault();
    if (attempt.trim()) setChecked(true);
  }

  return (
    <main className="ended">
      <h1>Sentence {index + 1} of {queue.length}</h1>
      <p className="lead">You said:</p>
      <h2>{mistake.said}</h2>
      <form onSubmit={check}>
        <label>
          Say it correctly aloud, then type it
          <textarea key={mistake.id} rows={2} autoFocus value={attempt} readOnly={checked} onChange={(e) => setAttempt(e.target.value)} />
        </label>
        {!checked && <button className="join" disabled={!attempt.trim()}>Check</button>}
      </form>
      {checked && (
        <div className="note" role="status">
          <h3>{same ? "Correct" : "A natural way to say it"}</h3>
          <h2>{mistake.better}</h2>
          <p className="lead">{mistake.why}</p>
          <div className="choices">
            <button className={same ? "join" : ""} onClick={() => next(true)}>{same ? "Next" : "Mine was also right"}</button>
            {!same && <button className="join" onClick={() => next(false)}>Practise it again later</button>}
          </div>
        </div>
      )}
      <button onClick={onLeave}>Back</button>
    </main>
  );
}
