"""These tests use a fake Whisper, so they are free and need no key or microphone."""

import io
import wave

import groq
import httpx
import pytest
from fastapi.testclient import TestClient

from server import transcriber
from server.main import app

client = TestClient(app)


def make_wav(seconds=1.0, rate=16000):
    file = io.BytesIO()
    with wave.open(file, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(bytes(int(seconds * rate) * 2))
    return file.getvalue()


@pytest.fixture(autouse=True)
def fake_whisper(monkeypatch):
    received = []

    def fake(audio):
        received.append(audio)
        return "I built a flood model"

    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setattr(transcriber, "ask_whisper", fake)
    return received


def send(audio, content_type="audio/wav"):
    return client.post("/transcribe", content=audio, headers={"Content-Type": content_type})


def test_audio_becomes_text(fake_whisper):
    audio = make_wav()
    response = send(audio)
    assert response.json() == {"text": "I built a flood model"}
    assert fake_whisper == [audio]


def test_two_minutes_are_accepted():
    assert send(make_wav(121)).status_code == 200


@pytest.mark.parametrize("audio, content_type, status", [
    (make_wav(126), "audio/wav", 413),
    (bytes(transcriber.MAX_BYTES + 1), "audio/wav", 413),
    (b"not audio", "audio/wav", 400),
    (b"", "audio/wav", 400),
    (make_wav(0), "audio/wav", 400),
    (make_wav(rate=8000), "audio/wav", 400),
    (make_wav(), "text/plain", 415),
])
def test_bad_audio_never_reaches_groq(fake_whisper, audio, content_type, status):
    response = send(audio, content_type)
    assert response.status_code == status
    assert isinstance(response.json()["detail"], str)
    assert fake_whisper == []


def test_missing_key_gives_a_clear_message(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY")
    response = send(make_wav())
    assert response.status_code == 503
    assert "GROQ_API_KEY" in response.json()["detail"]


def test_free_limit_gives_a_clear_message(monkeypatch):
    def limited(audio):
        request = httpx.Request("POST", "http://test")
        raise groq.RateLimitError("limit", response=httpx.Response(429, request=request), body=None)

    monkeypatch.setattr(transcriber, "ask_whisper", limited)
    response = send(make_wav())
    assert response.status_code == 429
    assert "Wait a minute" in response.json()["detail"]
