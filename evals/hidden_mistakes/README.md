# Does Whisper hide grammar mistakes?

The coach can only correct mistakes that it can see. Whisper may write "I am studying" when someone said "I am study". This small test counts how often that happens.

`sentences.csv` has 20 interview sentences. Each has one mistake: 4 each for articles, verb endings, tense, prepositions and word order.

## 1. Record

1. Open **Sound Recorder** on Windows 11.
2. Open its settings and set **Recording format** to **WAV**.
3. Record the first sentence from the `wrong` column of `sentences.csv`. Say the mistake exactly as it is written, at your normal speed. Do not stress the mistake.
4. Make one recording for each sentence. Keep each one under 15 seconds.
5. Put the files in `evals/hidden_mistakes/recordings/` and name them `01.wav` to `20.wav`. The number is the `id`.

Git ignores the recordings folder, so your voice is never uploaded to GitHub. The script sends the recordings to Groq.

You can start with a few sentences and record the others later.

## 2. Send them to Whisper

Run this in the main project folder:

```powershell
.venv\Scripts\python -m evals.hidden_mistakes.run
```

It waits 7 seconds before each recording, so 20 take about 3 minutes. Each result is saved at once, and the same recording is never sent twice. If it stops, run it again and it continues.

## 3. Check the results

Open `results.csv`, listen to each recording and fill in two columns:

- `said_as_written`: write `yes`, or `no` if you corrected the mistake by accident. Rows with `no` are left out of the totals.
- `my_label`: leave it empty if `auto_label` is right. If it is wrong, write `kept`, `hidden` or `unclear`.

| Label | Meaning |
| --- | --- |
| kept | Whisper wrote the mistake |
| hidden | Whisper wrote the correct version |
| unclear | Whisper wrote something else |

Whisper can also fix a mistake in a different way. For example, "We solved problem together" may become "We solved problems together". The script says `unclear`, but the mistake is gone, so write `hidden` in `my_label`.

If you cannot clearly hear the mistake in your own recording, record the sentence again. You cannot say that Whisper hid a mistake that was not clear.

Save the file as CSV, close Excel, then see the totals. This does not use Groq:

```powershell
.venv\Scripts\python -m evals.hidden_mistakes.run --report
```

If you record a sentence again, run step 2 again. Only that sentence is sent, and its two columns are cleared.

## Limits

- This is one speaker and 4 sentences per type. It can show a pattern, not an exact rate.
- Sentences read aloud can differ from natural speech.
- The interview page records with noise reduction, so its results can differ a little.
