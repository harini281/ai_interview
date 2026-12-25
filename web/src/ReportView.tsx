import { useEffect, useRef, useState } from "react";
import { getReport, type Message, type Report, type Setup } from "./api";
import { addSession, overall, type Session } from "./store";

export const SKILLS: [keyof Report["scores"], string][] = [
  ["grammar", "Grammar"],
  ["vocabulary", "Vocabulary"],
  ["clarity", "Clarity"],
  ["answers", "Answers"],
];

/** The feedback for one call. */
export function ReportCard({ session }: { session: Session }) {
  const { report, score, wordsPerMinute } = session;
  return (
    <section className="report">
      <div className="score">
        <strong>{score}</strong>
        <span>out of 100</span>
        <p>{report.summary}</p>
      </div>
      <div className="bars">
        {SKILLS.map(([key, label]) => (
          <div key={key}>
            <span>{label}</span>
            <i><b style={{ width: `${report.scores[key] * 10}%` }} /></i>
            <span>{report.scores[key]}/10</span>
          </div>
        ))}
      </div>
      {wordsPerMinute && (
        <p>
          You spoke about <b>{wordsPerMinute} words a minute</b>. Around 120 to 150 is comfortable to follow.
        </p>
      )}
      <h2>{report.fixes.length ? "Fix these sentences" : "No clear sentence mistakes found"}</h2>
      {report.fixes.map((fix, i) => (
        <div className="fix" key={i}>
          <p>You said: {fix.said}</p>
          <p><b>Better: {fix.better}</b></p>
          <p className="lead">{fix.why}</p>
        </div>
      ))}
      {report.reviews && report.reviews.length > 0 && (
        <>
          <h2>Your answers, one by one</h2>
          {report.reviews.map((review, i) => (
            <div className="fix" key={i}>
              <h3>{review.question}</h3>
              <p><b>Good:</b> {review.good}</p>
              <p><b>Add next time:</b> {review.missing}</p>
            </div>
          ))}
        </>
      )}
      <div className="note">
        <h3>A stronger answer to: {report.stronger.question}</h3>
        <p>{report.stronger.answer}</p>
      </div>
      <div className="note">
        <h3>Practise this next</h3>
        <p>{report.exercise}</p>
      </div>
      <p className="privacy">
        The score comes from an AI and only from the words in your transcript. Speech to text may have
        changed some of them. It does not judge pronunciation. Small changes between two calls are normal.
      </p>
    </section>
  );
}

type Props = { setup: Setup; messages: Message[]; wordsPerMinute: number | null };

/** Ask for the feedback once, show it and save it. */
export default function NewReport({ setup, messages, wordsPerMinute }: Props) {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  const asked = useRef(false);

  async function ask() {
    setError("");
    try {
      const report = await getReport(setup, messages);
      const next = { at: Date.now(), type: setup.interview_type, score: overall(report.scores), wordsPerMinute, report };
      setSession(next);
      if (!addSession(next)) setError("This browser could not save your score.");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    ask();
  }, []);

  return (
    <>
      {session && <ReportCard session={session} />}
      {!session && !error && <p role="status">Reading your answers and working out your score...</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {error && !session && <button onClick={ask}>Try again</button>}
    </>
  );
}
