import { type ChangeEvent, useState } from "react";
import { readCV } from "./api";

export type Material = { cv: string; job: string };

type Props = {
  material: Material;
  onMaterial: (material: Material) => void;
  facts: string[];
  topics: string[];
  onNotes: (facts: string[], topics: string[]) => void;
  preparing: boolean;
  onPrepare: () => void;
};

/** Add a CV and a job advert, then see what the interviewer will ask about. */
export default function Notes({ material, onMaterial, facts, topics, onNotes, preparing, onPrepare }: Props) {
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const enough = (material.cv + " " + material.job).trim().split(/\s+/).length >= 10;

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setReading(true);
    setError("");
    try {
      onMaterial({ ...material, cv: await readCV(file) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
      input.value = ""; // so the same file can be chosen again
    }
  }

  if (topics.length) {
    return (
      <div className="note">
        <h3>Your interviewer will ask about</h3>
        <ul className="topics">
          {topics.map((topic) => (
            <li key={topic}>
              {topic}
              <button
                type="button"
                aria-label={`Remove: ${topic}`}
                onClick={() => {
                  const left = topics.filter((other) => other !== topic);
                  onNotes(left.length ? facts : [], left);
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => onNotes([], [])}>Use another CV or job</button>
      </div>
    );
  }

  return (
    <details className="note">
      <summary>Get questions from your CV and a job advert</summary>
      <label>
        CV as a PDF
        <input type="file" accept="application/pdf,.pdf" onChange={choose} disabled={reading} />
      </label>
      {reading && <p role="status">Reading your CV...</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <label>
        CV text
        <textarea
          rows={4}
          maxLength={12000}
          placeholder="Choose a PDF, or paste your CV here"
          value={material.cv}
          onChange={(e) => onMaterial({ ...material, cv: e.target.value })}
        />
      </label>
      <label>
        Job advert
        <textarea
          rows={4}
          maxLength={8000}
          placeholder="Paste the job description here"
          value={material.job}
          onChange={(e) => onMaterial({ ...material, job: e.target.value })}
        />
      </label>
      <p className="privacy">
        Email addresses, phone numbers and links are removed before the text goes to Groq. Remove anything
        else that you want to keep private.
      </p>
      <button type="button" disabled={!enough || preparing || reading} onClick={onPrepare}>
        {preparing ? "Preparing..." : "Prepare my questions"}
      </button>
    </details>
  );
}
