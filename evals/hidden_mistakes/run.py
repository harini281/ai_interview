"""Send my recordings to Whisper once, then show which mistakes it kept or hid.

python -m evals.hidden_mistakes.run            send new recordings, then show the results
python -m evals.hidden_mistakes.run --report   only show the results, without using Groq
"""

import csv
import hashlib
import os
import sys
import time
from pathlib import Path

import groq
from dotenv import load_dotenv

from evals.hidden_mistakes.compare import LABELS, label
from server import transcriber

FOLDER = Path(__file__).parent
WAIT_SECONDS = 7  # at most 9 requests in any minute

COLUMNS = [
    "id", "type", "wrong", "correct", "whisper",
    "auto_label", "my_label", "said_as_written", "recording",
]


class Stop(Exception):
    """A problem that the user can fix. The message says how."""


def read_csv(path: Path) -> list[dict]:
    data = path.read_bytes()
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp1252", errors="replace")  # Excel may save in this older format
    return list(csv.DictReader(text.splitlines()))


def read_sentences(folder: Path) -> dict[int, dict]:
    return {int(row["id"]): row for row in read_csv(folder / "sentences.csv")}


def read_results(folder: Path) -> dict[int, dict]:
    path = folder / "results.csv"
    if not path.exists():
        return {}
    results = {}
    for row in read_csv(path):
        if not set(COLUMNS) <= row.keys():
            raise Stop("results.csv has missing columns. Save it from Excel as a CSV file with commas.")
        if not row["id"]:
            continue  # an empty line
        for column, allowed in {"my_label": LABELS, "said_as_written": ("yes", "no")}.items():
            row[column] = (row[column] or "").strip().lower()
            if row[column] and row[column] not in allowed:
                raise Stop(f'Sentence {row["id"]}: {column} must be {", ".join(allowed)} or empty.')
        results[int(row["id"])] = {column: row[column] for column in COLUMNS}
    return results


def save_results(folder: Path, results: dict[int, dict]) -> None:
    # Write a second file first, then swap. A crash cannot leave a half written results.csv.
    new = folder / "results.new.csv"
    with new.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, COLUMNS)
        writer.writeheader()
        writer.writerows(results[number] for number in sorted(results))
    try:
        os.replace(new, folder / "results.csv")
    except PermissionError:
        new.unlink()
        raise


def check_can_save(folder: Path) -> None:
    """Excel blocks saving while a file is open. Find out before using a Groq request."""
    path = folder / "results.csv"
    try:
        if path.exists():
            path.open("r+b").close()  # opens it for writing, but changes nothing
        else:
            save_results(folder, {})
    except PermissionError:
        raise Stop("results.csv cannot be saved. Close it in Excel, then run this again. "
                   "Nothing was sent to Groq for this recording.")


def find_new_recordings(folder: Path, sentences: dict, results: dict) -> list[tuple[int, bytes, str]]:
    """Return the recordings that Whisper has not heard yet. Check them all before sending any."""
    new, seen = [], {}
    for number in sentences:
        path = folder / "recordings" / f"{number:02}.wav"
        if not path.exists():
            continue
        audio = path.read_bytes()
        if audio[:4] != b"RIFF" or audio[8:12] != b"WAVE":
            raise Stop(f"{path.name} is not a WAV file. Choose WAV in the recorder, then record it again.")
        if len(audio) > transcriber.MAX_BYTES:
            raise Stop(f"{path.name} is too big. Record only the one sentence.")
        # The fingerprint changes if the sound changes. The first letters stop Excel
        # from reading it as a number.
        fingerprint = "sha256:" + hashlib.sha256(audio).hexdigest()
        if fingerprint in seen:
            raise Stop(f"{path.name} is a copy of {seen[fingerprint]}. Record it again.")
        seen[fingerprint] = path.name
        if results.get(number, {}).get("recording") != fingerprint:
            new.append((number, audio, fingerprint))
    return new


def send_new_recordings(folder: Path) -> None:
    sentences, results = read_sentences(folder), read_results(folder)
    new = find_new_recordings(folder, sentences, results)
    if not new:
        print("No new recordings to send.")
        return

    check_can_save(folder)
    if not os.getenv("GROQ_API_KEY"):
        raise Stop("There is no GROQ_API_KEY. Add it to the .env file.")

    print(f"Sending {len(new)} recordings. This takes about {len(new) * (WAIT_SECONDS + 1)} seconds.")
    for number, audio, fingerprint in new:
        # Wait before every request, also the first, in case the script ran a moment ago.
        time.sleep(WAIT_SECONDS)
        check_can_save(folder)  # Excel may have opened it since the last recording
        try:
            text = transcriber.ask_whisper(audio)
        except groq.RateLimitError:
            raise Stop("The Groq free limit is reached. Finished sentences are saved. Run this again later.")
        except groq.AuthenticationError:
            raise Stop("Groq did not accept the key. Check GROQ_API_KEY in the .env file.")
        except groq.APIError:
            raise Stop("Groq did not answer. Finished sentences are saved. Run this again.")

        # Read the file again, so labels typed in Excel during the wait are not lost.
        results = read_results(folder)
        if results.get(number, {}).get("my_label") or results.get(number, {}).get("said_as_written"):
            print(f"{number:02} was recorded again, so your old my_label and said_as_written are cleared.")
        sentence = sentences[number]
        results[number] = {
            **{column: sentence[column] for column in ("id", "type", "wrong", "correct")},
            "whisper": text,
            "auto_label": label(text, sentence["wrong_part"], sentence["correct_part"]),
            "my_label": "",
            "said_as_written": "",
            "recording": fingerprint,
        }
        while True:
            try:
                save_results(folder, results)
                break
            except PermissionError:
                # Whisper has already answered, so keep the answer until it can be saved.
                input("results.csv cannot be saved. Close it in Excel, then press Enter.")
        print(f'{number:02} {results[number]["auto_label"]}: {text}')


def count_labels(results: dict[int, dict]) -> dict[str, dict[str, int]]:
    """Count per mistake type. My label wins. Rows I did not say as written are left out."""
    totals: dict[str, dict[str, int]] = {}
    for row in results.values():
        counts = totals.setdefault(row["type"], dict.fromkeys(LABELS, 0))
        if row["said_as_written"] != "no":
            counts[row["my_label"] or row["auto_label"]] += 1
    return totals


def report(folder: Path) -> str:
    sentences, results = read_sentences(folder), read_results(folder)
    if not results:
        return "There are no results yet."

    lines = []
    for number, row in sorted(results.items()):
        final = row["my_label"] or row["auto_label"]
        if row["said_as_written"] == "no":
            final = "left out"
        lines += [f'{number:02} {final:8}  I said:  {row["wrong"]}', f'{"":13}Whisper: {row["whisper"]}']

    totals = count_labels(results)
    totals["TOTAL"] = {name: sum(counts[name] for counts in totals.values()) for name in LABELS}
    lines += ["", f'{"type":13}' + "".join(f"{name:>9}" for name in LABELS)]
    lines += [f"{kind:13}" + "".join(f"{counts[name]:9}" for name in LABELS) for kind, counts in totals.items()]
    lines.append("")

    left_out = sum(row["said_as_written"] == "no" for row in results.values())
    unchecked = sum(row["said_as_written"] == "" for row in results.values())
    if left_out:
        lines.append(f"{left_out} left out, because I did not say the sentence as written.")
    if unchecked:
        lines.append(f"{unchecked} counted, but said_as_written is still empty. Listen and fill it in.")
    missing = [f"{number:02}" for number in sentences if number not in results]
    if missing:
        lines.append(f"No result yet for: {', '.join(missing)}")
    return "\n".join(lines)


def main() -> None:
    sys.stdout.reconfigure(errors="replace")  # an unusual letter must not stop the script
    try:
        if "--report" not in sys.argv:
            load_dotenv()
            send_new_recordings(FOLDER)
        print("\n" + report(FOLDER))
    except Stop as problem:
        sys.exit(str(problem))


if __name__ == "__main__":
    main()
