"""The interviewer's human voice, made by Orpheus on Groq. If it fails, the page uses the browser's voice."""

from functools import lru_cache

from groq import Groq

MODEL = "canopylabs/orpheus-v1-english"
VOICES = {"maya": "hannah", "arun": "daniel"}
MAX_CHARACTERS = 200  # Groq's limit for one request, so the page sends long replies in parts


@lru_cache(maxsize=32)  # The greeting is the same in every call, so make it only once.
def ask_orpheus(text: str, voice: str) -> bytes:
    """Call Groq. Tests replace this function, so they need no key."""
    result = Groq(timeout=15, max_retries=0).audio.speech.create(
        model=MODEL, voice=voice, input=text, response_format="wav"
    )
    return result.read()
