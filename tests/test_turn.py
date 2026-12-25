"""These tests use a fake AI, so they are free, fast and need no key."""

import pytest
from fastapi.testclient import TestClient

from server import interviewer
from server.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def fake_ai(monkeypatch):
    sent = []

    def fake(messages):
        sent.append(messages)
        return f"Reply {len(sent)}"

    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setattr(interviewer, "ask_model", fake)
    return sent


def send(messages, total=5):
    return client.post(
        "/turn",
        json={"interview_type": "AI/ML internship", "total_questions": total, "messages": messages},
    )


@pytest.mark.parametrize("total", [1, 5, 8])
def test_full_interview_reaches_goodbye(fake_ai, total):
    messages, numbers = [], []
    while True:
        response = send(messages, total)
        assert response.status_code == 200
        data = response.json()
        numbers.append(data["question_number"])
        messages.append({"role": "maya", "text": data["reply"]})
        if data["done"]:
            break
        messages.append({"role": "candidate", "text": "My answer"})

    assert numbers == [0, *range(1, total + 1), total]
    assert "say goodbye" in fake_ai[-1][0]["content"]
    assert all("say goodbye" not in call[0]["content"] for call in fake_ai[:-1])


def test_ai_receives_the_earlier_answers(fake_ai):
    send([
        {"role": "maya", "text": "Hi"},
        {"role": "candidate", "text": "I built a flood model"},
        {"role": "maya", "text": "Tell me more"},
        {"role": "candidate", "text": "It uses rainfall data"},
    ])
    assert [m["content"] for m in fake_ai[0][1:]] == [
        "Hi", "I built a flood model", "Tell me more", "It uses rainfall data",
    ]


def test_wrong_order_is_refused():
    assert send([{"role": "candidate", "text": "Hello"}]).status_code == 422


def test_missing_key_gives_a_clear_message(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY")
    response = send([{"role": "maya", "text": "Hi"}, {"role": "candidate", "text": "Hello"}])
    assert response.status_code == 503
    assert "GROQ_API_KEY" in response.json()["detail"]
