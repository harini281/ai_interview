"""The web server.

/cv reads a PDF, /plan makes interview notes, /turn returns the interviewer's reply, /speak the voice, /transcribe your words as text,
and /report the feedback after the call.
"""

import os
from contextlib import contextmanager

import groq
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from server import coach, interviewer, planner, speaker, transcriber
from server.interviewer import MAX_REPEATS, Person, TurnRequest, TurnResponse, greeting

load_dotenv()

app = FastAPI(title="AI interview coach")


@contextmanager
def clear_groq_errors():
    """Check the key first, then turn Groq errors into messages the candidate can understand."""
    if not os.getenv("GROQ_API_KEY"):
        raise HTTPException(503, "The server has no GROQ_API_KEY. Add it to the .env file and restart.")
    try:
        yield
    except groq.RateLimitError:
        raise HTTPException(429, "The free limit is reached. Wait a minute and send again.")
    except groq.AuthenticationError:
        raise HTTPException(503, "Groq did not accept the key. Check GROQ_API_KEY in the .env file.")
    except groq.APIError:
        raise HTTPException(502, "The AI service did not answer. Send again.")


@app.post("/turn")
def turn(request: TurnRequest) -> TurnResponse:
    # An empty conversation means the call has just started. No AI call is needed.
    if not request.messages:
        return TurnResponse(reply=greeting(request.interviewer), question_number=0, done=False)

    question_number = min(request.answers, request.total_questions)

    if request.asks_repeat and request.repeats > MAX_REPEATS:
        return TurnResponse(
            reply=interviewer.too_many_repeats_reply(request),
            question_number=question_number,
            done=False,
            keep=False,
        )

    with clear_groq_errors():
        reply = interviewer.ask_model(interviewer.build_messages(request))
    if not reply:
        raise HTTPException(502, "The AI sent an empty reply. Send again.")

    done = not request.asks_repeat and request.answers == request.total_questions + 1
    return TurnResponse(reply=reply, question_number=question_number, done=done)


async def read_body(request: Request, limit: int, too_big: str) -> bytes:
    """Read an upload straight into memory. A normal file upload could be saved in a temporary file."""
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > limit:
            raise HTTPException(413, too_big)
    return bytes(data)


class CVText(BaseModel):
    text: str


@app.post("/cv")
async def cv(request: Request) -> CVText:
    if request.headers.get("content-type") != "application/pdf":
        raise HTTPException(415, "Choose a PDF file, or paste the text of your CV.")
    data = await read_body(request, planner.MAX_PDF_BYTES, "This PDF is bigger than 5 MB. Paste the text instead.")
    try:
        return CVText(text=await run_in_threadpool(planner.read_pdf, data))
    except planner.UnreadableCV as error:
        raise HTTPException(400, str(error))


@app.post("/plan")
def plan(request: planner.PlanRequest) -> planner.Plan:
    with clear_groq_errors():
        try:
            return planner.make_plan(request)
        except planner.NoGoodPlan:
            raise HTTPException(502, "The questions could not be prepared. Try again.")


@app.post("/report")
def report(request: coach.ReportRequest) -> coach.Report:
    if coach.count_words(request.answers) < coach.MIN_WORDS:
        raise HTTPException(400, "There were too few words for a fair score. Say a little more next time.")
    with clear_groq_errors():
        try:
            return coach.make_report(request)
        except coach.NoGoodReport:
            raise HTTPException(502, "The coach sent a broken report. Try again.")


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=speaker.MAX_CHARACTERS)
    interviewer: Person = "maya"


@app.post("/speak")
def speak(request: SpeakRequest) -> Response:
    with clear_groq_errors():
        try:
            audio = speaker.ask_orpheus(request.text, speaker.VOICES[request.interviewer])
        except groq.APIStatusError as error:
            if "terms" in str(error).lower():
                raise HTTPException(503, "Accept the terms for the human voice once in the Groq console.")
            raise
    return Response(audio, media_type="audio/wav")


class Transcript(BaseModel):
    text: str  # Empty if no words were heard.


@app.post("/transcribe")
async def transcribe(request: Request) -> Transcript:
    # The page sends the raw audio as the request body. A normal file upload could be
    # written to a temporary file on disk, and we promise never to save recordings.
    if request.headers.get("content-type") != "audio/wav":
        raise HTTPException(415, "The audio must be a WAV file.")

    audio = await read_body(request, transcriber.MAX_BYTES, "The recording is too big.")
    try:
        seconds = transcriber.audio_seconds(audio)
    except ValueError as error:
        raise HTTPException(400, str(error))
    if seconds > transcriber.MAX_SECONDS:
        raise HTTPException(413, "The recording is longer than 2 minutes.")
    if seconds == 0:
        raise HTTPException(400, "The recording is empty.")

    with clear_groq_errors():
        # The Groq call waits for an answer, so run it where it cannot block other requests.
        text = await run_in_threadpool(transcriber.ask_whisper, audio)
    return Transcript(text=text)
