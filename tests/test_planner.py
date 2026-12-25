"""These tests use a fake planner, so they are free and need no key."""

import io
import json

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter

from server import interviewer, planner
from server.main import app

client = TestClient(app)
CV = "Harini. Built a flood model with Python and rainfall data. Studied IT from 2023 - 2027 at SLIIT in Malabe."
GOOD = json.dumps({"facts": ["Built a flood model"], "topics": ["How you cleaned the rainfall data"]})


@pytest.fixture
def replies(monkeypatch):
    waiting, sent = [], []
    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setattr(planner, "ask_planner", lambda messages: (sent.append(messages), waiting.pop(0))[1])
    waiting_sent = type("Log", (), {"waiting": waiting, "sent": sent})
    return waiting_sent


def make_pdf(text):
    """A very small real PDF with one line of text."""
    stream = f"BT /F1 12 Tf 40 700 Td ({text}) Tj ET".encode()
    parts = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    data, places = b"%PDF-1.4\n", []
    for number, part in enumerate(parts, 1):
        places.append(len(data))
        data += b"%d 0 obj\n%s\nendobj\n" % (number, part)
    table = len(data)
    data += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % place for place in places)
    return data + b"trailer << /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % table


def send_pdf(data, kind="application/pdf"):
    return client.post("/cv", content=data, headers={"Content-Type": kind})


def test_pdf_becomes_text():
    response = send_pdf(make_pdf(CV))
    assert response.status_code == 200
    assert "flood model" in response.json()["text"]


def test_bad_files_get_clear_messages():
    empty = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(200, 200)
    writer.write(empty)
    assert "only a picture" in send_pdf(empty.getvalue()).json()["detail"]
    assert "Paste" in send_pdf(b"not a pdf").json()["detail"]
    assert send_pdf(b"x", "image/png").status_code == 415
    assert send_pdf(bytes(planner.MAX_PDF_BYTES + 1)).status_code == 413


def test_contact_details_never_reach_the_ai(replies):
    replies.waiting.append(GOOD)
    cv = CV + " harini@example.com +94 77 123 4567 linkedin.com/in/harini https://github.com/harini"
    assert client.post("/plan", json={"interview_type": "HR", "cv": cv}).status_code == 200
    sent = replies.sent[0][1]["content"]
    assert not any(secret in sent for secret in ["example.com", "4567", "linkedin.com", "github.com"])
    assert "2023 - 2027" in sent


def test_a_broken_plan_is_tried_once_more(replies):
    replies.waiting += ["not json", GOOD]
    assert client.post("/plan", json={"interview_type": "HR", "cv": CV}).json()["topics"]
    replies.waiting += ["{}", "{}"]
    assert client.post("/plan", json={"interview_type": "HR", "cv": CV}).status_code == 502


def test_nothing_to_plan_is_refused(replies):
    assert client.post("/plan", json={"interview_type": "HR"}).status_code == 422
    assert replies.sent == []


def test_the_interviewer_gets_the_notes(monkeypatch):
    sent = []
    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setattr(interviewer, "ask_model", lambda messages: (sent.append(messages), "Hi")[1])
    messages = [{"role": "maya", "text": "Hi"}, {"role": "candidate", "text": "I am fine"}]
    data = {"interview_type": "HR", "messages": messages, "facts": ["Built a flood model"], "topics": ["Python"]}
    assert client.post("/turn", json=data).status_code == 200
    assert "- Built a flood model" in sent[0][0]["content"]
    client.post("/turn", json={"interview_type": "HR", "messages": messages})
    assert "flood" not in sent[1][0]["content"]
