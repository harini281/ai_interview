import { useState } from "react";
import { ReportCard, SKILLS } from "./ReportView";
import { deleteSession, getMistakes, getSessions, TIMES_TO_FIX } from "./store";

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export default function Progress({ onPractise }: { onPractise: () => void }) {
  const [sessions, setSessions] = useState(getSessions);
  const [open, setOpen] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  if (!sessions.length) {
    return (
      <section className="progress">
        <h2>Your progress</h2>
        <p className="lead">Finish a call to get your first score. After two calls you can see how you change.</p>
      </section>
    );
  }

  // One call can be lucky or unlucky, so compare groups of up to three calls when there are enough.
  const group = Math.min(3, Math.floor(sessions.length / 2)) || 1;
  const first = sessions.slice(0, group);
  const last = sessions.slice(-group);
  const before = Math.round(average(first.map((s) => s.score)));
  const now = Math.round(average(last.map((s) => s.score)));
  const skills = SKILLS.map(([key, label]) => {
    const value = average(last.map((s) => s.report.scores[key]));
    return { label, value, change: Math.round((value - average(first.map((s) => s.report.scores[key]))) * 10) / 10 };
  });
  const weakest = skills.reduce((a, b) => (b.value < a.value ? b : a));
  const mistakes = getMistakes();
  const fixed = mistakes.filter((m) => m.correct >= TIMES_TO_FIX).length;
  const shown = sessions.slice(-10);

  return (
    <section className="progress">
      <h2>
        {sessions.length === 1
          ? `Your first score is ${now} out of 100`
          : now > before
            ? `You improved from ${before} to ${now} out of 100`
            : now < before
              ? `Your score went from ${before} to ${now} out of 100`
              : `Your score is steady at ${now} out of 100`}
      </h2>

      <div className="history" role="img" aria-label={`Last scores: ${shown.map((s) => s.score).join(", ")}`}>
        {shown.map((s) => (
          <div key={s.at}>
            <b>{s.score}</b>
            <i style={{ height: `${s.score * 1.6}px` }} />
            <span>{new Date(s.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
          </div>
        ))}
      </div>

      <div className="skills">
        {skills.map(({ label, value, change }) => (
          <div key={label}>
            <strong>{value.toFixed(value % 1 ? 1 : 0)}</strong>
            <span>{label}</span>
            {sessions.length > 1 && <span className="lead">{change ? `${signed(change)} since you started` : "no change"}</span>}
          </div>
        ))}
        <div>
          <strong>{fixed}/{mistakes.length}</strong>
          <span>Mistakes fixed</span>
        </div>
      </div>

      <p>Practise this most: <b>{weakest.label}</b></p>
      {fixed < mistakes.length && <button className="join" onClick={onPractise}>Practise my mistakes</button>}

      <h3>Past calls</h3>
      {[...sessions].reverse().map((s) => (
        <div className="past" key={s.at}>
          <span>{new Date(s.at).toLocaleDateString()}, {s.type}, <b>{s.score}</b></span>
          <button onClick={() => setOpen(open === s.at ? null : s.at)}>{open === s.at ? "Close" : "Open"}</button>
          <button
            onClick={() => {
              if (deleting !== s.at) return setDeleting(s.at);
              deleteSession(s.at);
              setSessions(getSessions());
            }}
          >
            {deleting === s.at ? "Yes, delete" : "Delete"}
          </button>
          {open === s.at && <ReportCard session={s} />}
        </div>
      ))}
    </section>
  );
}
