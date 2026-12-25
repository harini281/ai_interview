"""Turn a recorded answer into text. The audio stays in memory and is never saved."""

import io
import wave

from groq import Groq

MODEL = "whisper-large-v3-turbo"
MAX_BYTES = 5 * 1024 * 1024
MAX_SECONDS = 125  # The page stops at 120 seconds. The rest covers the moment before speech starts.


def audio_seconds(audio: bytes) -> float:
    """Return the length. Raise ValueError if this is not the audio our page sends."""
    try:
        with wave.open(io.BytesIO(audio)) as wav:
            if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, 16000):
                raise ValueError("The audio must be mono, 16 bit and 16 kHz.")
            # Count the real sound data, because the length written in the file could be wrong.
            return len(wav.readframes(wav.getnframes())) / (2 * 16000)
    except (wave.Error, EOFError) as error:
        raise ValueError("This is not a WAV file.") from error


def ask_whisper(audio: bytes) -> str:
    """Call Groq. Tests replace this function, so they need no key."""
    # No automatic retries: free limits are small, and the page has a Try again button.
    result = Groq(timeout=30, max_retries=0).audio.transcriptions.create(
        model=MODEL,
        file=("answer.wav", audio),
        language="en",
        temperature=0,
    )
    return result.text.strip()
