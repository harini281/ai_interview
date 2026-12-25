// These tests use a fake server, so they are free and need no key or microphone.
import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { transcribe } from "../src/api.ts";

const audio = new Blob(["sound"], { type: "audio/wav" });

/** Give these answers, one for each request. Remember every recording and every wait. */
function fakeServer(...statuses: number[]) {
  const sent: unknown[] = [];
  const waits: unknown[] = [];
  mock.method(globalThis, "fetch", async (_path: string, options: RequestInit) => {
    sent.push(options.body);
    const status = statuses[sent.length - 1];
    if (status === undefined) throw new Error("Too many requests were sent.");
    if (status === 0) throw new TypeError("No connection");
    return Response.json(status === 200 ? { text: "Hello" } : { detail: `Problem ${status}` }, { status });
  });
  mock.method(globalThis, "setTimeout", (run: () => void, wait: number) => {
    waits.push(wait);
    queueMicrotask(run);
  });
  return { sent, waits };
}

afterEach(() => mock.restoreAll());

test("a good answer needs one request", async () => {
  const { sent, waits } = fakeServer(200);
  assert.equal(await transcribe(audio), "Hello");
  assert.deepEqual([sent.length, waits], [1, []]);
});

test("after one 502 the same recording is sent again after 1 second", async () => {
  const { sent, waits } = fakeServer(502, 200);
  assert.equal(await transcribe(audio), "Hello");
  assert.deepEqual(waits, [1000]);
  assert.equal(sent.length, 2);
  assert.ok(sent.every((body) => body === audio));
});

test("after two 502 errors it stops and shows the error", async () => {
  const { sent } = fakeServer(502, 502);
  await assert.rejects(transcribe(audio), /Problem 502/);
  assert.equal(sent.length, 2);
});

for (const status of [429, 400, 413, 503]) {
  test(`${status} is never sent again`, async () => {
    const { sent, waits } = fakeServer(status);
    await assert.rejects(transcribe(audio), new RegExp(`Problem ${status}`));
    assert.deepEqual([sent.length, waits], [1, []]);
  });
}

test("a 429 after a 502 is not sent a third time", async () => {
  const { sent } = fakeServer(502, 429);
  await assert.rejects(transcribe(audio), /Problem 429/);
  assert.equal(sent.length, 2);
});

test("no connection to the server is not sent again", async () => {
  const { sent } = fakeServer(0);
  await assert.rejects(transcribe(audio), /cannot reach the server/);
  assert.equal(sent.length, 1);
});
