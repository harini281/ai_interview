# AI interview coach

Practise job interviews in English with Maya or Arun, two AI interviewers.

**Status:** step 3 of 7. A full interview works like a video call, by voice or typing. After the call you get a score, corrections and practice, and you can follow your progress.

## Run it

You need Python 3.11 or newer, Node.js 22 or newer, and a free key from [Groq](https://console.groq.com/keys).

**1. Add your key.** Copy `.env.example`, name the copy `.env`, and paste your key after `GROQ_API_KEY=`.

**2. Start the server** in the main project folder.

Windows (PowerShell):

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn server.main:app --reload
```

Mac or Linux:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn server.main:app --reload
```

**3. Start the web page** in a second terminal.

```bash
cd web
npm install
npm run dev
```

Open the address it shows, usually http://localhost:5173. Allow the microphone when the browser asks.

## Test it

The tests use a fake AI, so they need no key or microphone.

```powershell
.venv\Scripts\python -m pytest
```

The page has a small test too. It needs Node.js 22.18 or newer.

```powershell
cd web
npm test
```

## How it works

Before the call you can add your CV as a PDF and a job advert. The server removes emails, phone numbers and links, and the AI turns the rest into short notes. The interviewer uses these notes to ask about your real projects.

1. The browser detects when you start and stop speaking, with [vad-react](https://github.com/ricky0123/vad). After 1.5 seconds of quiet it sends your answer. You can change this time before the call. If your sentence sounds unfinished, for example it ends with "because", Maya waits longer.
2. `/transcribe` turns the audio into text with Whisper on Groq.
3. The browser sends the whole conversation to `/turn`. The server keeps no memory. Python counts the real answers and chooses Maya's next job, and the AI model only writes the words.
4. `/speak` turns Maya's reply into a human voice with Orpheus on Groq, and her lips follow the sound. If that fails, the browser's own voice is used. The microphone is silent until she finishes.

5. After the call, `/report` scores grammar, vocabulary, clarity and answers. Python checks the AI's JSON, tries once more if it is broken, and removes every correction whose quote you did not really say.

The interviewer's face is a photo of an invented person, made with AI. A small WebGL shader bends the photo, so the lips follow the voice and the eyes blink. No video service is needed.

Short messages such as "What do you mean?" do not count as answers. Maya explains the question again, up to 5 times. After that she asks you to answer as best you can.

## Privacy

Your audio goes through the server to Groq to become text. The app keeps it in memory only and never saves it. An answer can be up to 2 minutes long.

The camera is optional. Your video is only shown on your own screen. It is never recorded or sent, so the interviewer cannot see you. Your scores, mistakes and interview notes are saved only in your browser. Your CV is read in memory and never saved.

## Known limits

- Refreshing the page ends the interview.
- The score comes from an AI, so small changes between two calls are normal. Look at the trend over several calls.
- Speech to text may correct a mistake before the coach sees it. `evals/hidden_mistakes` is being built to measure this.
- Repeat requests are found with English patterns, so an unusual wording can still count as an answer.
- Groq's free limit for the human voice is small. After it is reached, Maya uses the browser's voice.
- Use headphones if Maya's voice reaches your microphone.
