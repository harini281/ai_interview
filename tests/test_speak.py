"""These tests use a fake voice, so they are free and need no key or speakers."""

import groq
import httpx
import pytest
from fastapi.testclient import TestClient

from server import speaker
from server.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def fake_voice(monkeypatch):
    spoken = []

    def fake(text, voice):
        spoken.append((text, voice))
        return b"RIFFsound"

    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setattr(speaker, "ask_orpheus", fake)
    return spoken


def fail_with(monkeypatch, error, status, text):
    def fake(*_):
        request = httpx.Request("POST", "http://test")
        raise error(text, response=httpx.Response(status, request=request), body=None)

    monkeypatch.setattr(speaker, "ask_orpheus", fake)


@pytest.mark.parametrize("person, voice", [("maya", "hannah"), ("arun", "daniel")])
def test_text_becomes_sound(fake_voice, person, voice):
    response = client.post("/speak", json={"text": "Hello", "interviewer": person})
    assert (response.status_code, response.content) == (200, b"RIFFsound")
    assert response.headers["content-type"] == "audio/wav"
    assert fake_voice == [("Hello", voice)]


@pytest.mark.parametrize("text", ["", "x" * 201])
def test_wrong_length_never_reaches_groq(fake_voice, text):
    assert client.post("/speak", json={"text": text}).status_code == 422
    assert fake_voice == []


def test_free_limit_gives_a_clear_message(monkeypatch):
    fail_with(monkeypatch, groq.RateLimitError, 429, "limit")
    assert client.post("/speak", json={"text": "Hello"}).status_code == 429


def test_terms_give_a_clear_message(monkeypatch):
    fail_with(monkeypatch, groq.BadRequestError, 400, "The model requires terms acceptance")
    response = client.post("/speak", json={"text": "Hello"})
    assert response.status_code == 503
    assert "terms" in response.json()["detail"]
