"""These tests use a fake coach, so they are free and need no key."""

import json

import pytest
from fastapi.testclient import TestClient

from server import coach
from server.main import app

client = TestClient(app)
LONG = "I am study computer science and last year I built a small app that helps students find free rooms in our building"
GOOD = {
    "summary": "Clear. Fix verbs.",
    "scores": {"grammar": 6, "vocabulary": 7, "clarity": 7, "answers": 6},
    "fixes": [
        {"said": "I am study computer science", "better": "I am studying computer science", "why": "Use the ing form."},
        {"said": "I goed to school", "better": "I went to school", "why": "The AI invented this quote."},
        {"said": "a small app", "better": "A small app.", "why": "Only capitals and a full stop."},
    ],
    "stronger": {"question": "Q", "answer": "A"},
    "exercise": "Talk for 5 minutes.",
}


@pytest.fixture
def replies(monkeypatch):
    waiting = []
    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setattr(coach, "ask_coach", lambda messages: waiting.pop(0))
    return waiting


def send(*answers):
    messages = []
    for answer in answers:
        messages += [{"role": "maya", "text": "Question?"}, {"role": "candidate", "text": answer}]
    return client.post("/report", json={"interview_type": "HR", "messages": messages})


def test_only_mistakes_that_were_said_are_kept(replies):
    replies.append(json.dumps(GOOD))
    data = send(LONG).json()
    assert [fix["said"] for fix in data["fixes"]] == ["I am study computer science"]
    assert data["scores"]["grammar"] == 6


@pytest.mark.parametrize("broken", ["not json", "{}", json.dumps({**GOOD, "scores": {**GOOD["scores"], "grammar": 11}})])
def test_a_broken_report_is_tried_once_more(replies, broken):
    replies += [broken, json.dumps(GOOD)]
    assert send(LONG).status_code == 200
    replies += [broken, broken, json.dumps(GOOD)]
    assert send(LONG).status_code == 502
    assert len(replies) == 1  # it did not ask a third time


def test_too_few_words_get_no_score(replies):
    assert send("Yes I am fine").status_code == 400
    # Repeat requests are not answers, so their words do not count.
    assert send(*["Sorry, can you repeat the question?"] * 5).status_code == 400
