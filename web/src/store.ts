// Past calls and fixed mistakes. They stay in this browser and are never sent to a server.
import type { Report } from "./api";

const KEY = "ai-interview-coach:v1";
export const TIMES_TO_FIX = 2;

export type Session = {
  at: number;
  type: string;
  score: number; // 0 to 100
  wordsPerMinute: number | null; // null when every answer was typed
  report: Report;
};
export type Mistake = Report["fixes"][number] & { id: string; correct: number };
type Saved = { sessions: Session[]; correct: Record<string, number> };

function load(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "");
    if (Array.isArray(saved.sessions) && saved.correct) return saved;
  } catch {
    // Nothing is saved yet, or the browser blocks it.
  }
  return { sessions: [], correct: {} };
}

function save(data: Saved): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export const getSessions = () => load().sessions; // oldest first

export function addSession(session: Session): boolean {
  const data = load();
  data.sessions.push(session);
  return save(data);
}

export function deleteSession(at: number) {
  const data = load();
  data.sessions = data.sessions.filter((session) => session.at !== at);
  save(data);
}

export function getMistakes(): Mistake[] {
  const { sessions, correct } = load();
  return sessions.flatMap(({ at, report }) =>
    report.fixes.map((fix, i) => ({ ...fix, id: `${at}-${i}`, correct: correct[`${at}-${i}`] ?? 0 })),
  );
}

export function countCorrect(id: string) {
  const data = load();
  data.correct[id] = (data.correct[id] ?? 0) + 1;
  save(data);
}

const NOTES_KEY = "ai-interview-coach:notes";
type Notes = { facts: string[]; topics: string[] };

export function loadNotes(): Notes {
  try {
    const { facts, topics } = JSON.parse(localStorage.getItem(NOTES_KEY) ?? "");
    if (Array.isArray(facts) && Array.isArray(topics)) return { facts, topics };
  } catch {
    // Nothing is saved yet.
  }
  return { facts: [], topics: [] };
}

export function saveNotes(notes: Notes) {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch {
    // They still work until the page is closed.
  }
}

/** The four skills count equally. */
export function overall(scores: Report["scores"]): number {
  const values = Object.values(scores);
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10);
}
