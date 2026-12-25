import type { PersonId } from "./people";

// The role "maya" means the interviewer, also when it is Arun.
export type Message = { role: "maya" | "candidate"; text: string };

export type Setup = {
  interviewer: PersonId;
  interview_type: string;
  about: string;
  facts: string[]; // short notes from the CV and the job advert
  topics: string[];
  total_questions: number;
};

export type Report = {
  summary: string;
  scores: { grammar: number; vocabulary: number; clarity: number; answers: number };
  fixes: { said: string; better: string; why: string }[];
  reviews?: { question: string; good: string; missing: string }[]; // older reports have none
  stronger: { question: string; answer: string };
  exercise: string;
};

export type Turn = {
  reply: string;
  question_number: number;
  done: boolean;
  keep: boolean; // false: show this exchange, but leave it out of the next request
};

async function request(path: string, type: string, body: string | Blob): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", headers: { "Content-Type": type }, body });
  } catch {
    throw new Error("The page cannot reach the server.");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    // Our own errors are text. Anything else means the Python server is not running.
    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : "The server did not answer correctly. Check that the Python server is running.",
    );
  }
  return response;
}

async function post<T>(path: string, type: string, body: string | Blob): Promise<T> {
  return (await request(path, type, body)).json();
}

export function getTurn(setup: Setup, messages: Message[]): Promise<Turn> {
  return post("/turn", "application/json", JSON.stringify({ ...setup, messages }));
}

export async function transcribe(audio: Blob): Promise<string> {
  const { text } = await post<{ text: string }>("/transcribe", "audio/wav", audio);
  return text;
}

export async function readCV(file: File): Promise<string> {
  return (await post<{ text: string }>("/cv", "application/pdf", file)).text;
}

export function getPlan(
  interview_type: string,
  cv: string,
  job: string,
): Promise<{ facts: string[]; topics: string[] }> {
  return post("/plan", "application/json", JSON.stringify({ interview_type, cv, job }));
}

export function getReport({ interview_type, about }: Setup, messages: Message[]): Promise<Report> {
  return post("/report", "application/json", JSON.stringify({ interview_type, about, messages }));
}

export async function getVoice(text: string, interviewer: PersonId): Promise<ArrayBuffer> {
  return (await request("/speak", "application/json", JSON.stringify({ text, interviewer }))).arrayBuffer();
}
