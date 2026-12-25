export type Message = { role: "maya" | "candidate"; text: string };

export type Setup = {
  interview_type: string;
  about: string;
  total_questions: number;
};

export type Turn = {
  reply: string;
  question_number: number;
  done: boolean;
  keep: boolean; // false: show this exchange, but leave it out of the next request
};

async function post<T>(path: string, type: string, body: string | Blob): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", headers: { "Content-Type": type }, body });
  } catch {
    throw new Error("The page cannot reach the server.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    // Our own errors are text. Anything else means the Python server is not running.
    throw new Error(
      typeof data?.detail === "string"
        ? data.detail
        : "The server did not answer correctly. Check that the Python server is running.",
    );
  }
  return data;
}

export function getTurn(setup: Setup, messages: Message[]): Promise<Turn> {
  return post("/turn", "application/json", JSON.stringify({ ...setup, messages }));
}

export async function transcribe(audio: Blob): Promise<string> {
  const { text } = await post<{ text: string }>("/transcribe", "audio/wav", audio);
  return text;
}
