"""These tests use a fake Whisper, so they are free and need no key or recordings."""

import re
import shutil

import groq
import httpx
import pytest

from evals.hidden_mistakes import run
from evals.hidden_mistakes.compare import contains, label

SENTENCES = run.read_sentences(run.FOLDER)


@pytest.fixture
def folder(tmp_path, monkeypatch):
    """A copy of the folder with no results, so tests never touch the real ones."""
    shutil.copy(run.FOLDER / "sentences.csv", tmp_path)
    (tmp_path / "recordings").mkdir()
    monkeypatch.setenv("GROQ_API_KEY", "test")
    return tmp_path


@pytest.fixture(autouse=True)
def fake(monkeypatch):
    """Record every request and every wait. Whisper always answers with a hidden mistake."""
    log = {"sent": [], "waits": []}

    def whisper(audio):
        log["sent"].append(audio)
        return "I built a model to predict floods."

    monkeypatch.setattr(run.transcriber, "ask_whisper", whisper)
    monkeypatch.setattr(run.time, "sleep", log["waits"].append)
    return log


def record(folder, number, sound):
    (folder / "recordings" / f"{number:02}.wav").write_bytes(b"RIFF0000WAVE" + sound)


def fill_in(folder, number, **columns):
    results = run.read_results(folder)
    results[number].update(columns)
    run.save_results(folder, results)


# The sentences


def test_there_are_20_sentences_with_4_of_each_type():
    types = [row["type"] for row in SENTENCES.values()]
    assert list(SENTENCES) == list(range(1, 21))
    assert {kind: types.count(kind) for kind in types} == {
        "article": 4, "verb ending": 4, "tense": 4, "preposition": 4, "word order": 4,
    }


@pytest.mark.parametrize("row", SENTENCES.values(), ids=lambda row: row["id"])
def test_every_sentence_gets_the_right_label(row):
    assert label(row["wrong"], row["wrong_part"], row["correct_part"]) == "kept"
    assert label(row["correct"], row["wrong_part"], row["correct_part"]) == "hidden"
    assert label("Thank you.", row["wrong_part"], row["correct_part"]) == "unclear"


# Change 3: comparing


@pytest.mark.parametrize("whisper, wrong, correct, expected", [
    ("i BUILT, model!", "built model", "built a model", "kept"),
    ("I built a model", "built model", "built a model", "hidden"),
    ("I built the model", "built model", "built a model", "unclear"),
    ("I'm study science", "I am study", "I am studying", "kept"),
    ("I\u2019m studying science", "I am study", "I am studying", "hidden"),
    ("I've worked there", "I work there", "I have worked there", "hidden"),
])
def test_label(whisper, wrong, correct, expected):
    assert label(whisper, wrong, correct) == expected


@pytest.mark.parametrize("short, long", [
    ("I'm", "I am"), ("don't", "do not"), ("can't", "cannot"), ("won't", "will not"),
    ("it's", "it is"), ("we're", "we are"), ("I'll", "I will"), ("they've", "they have"),
])
def test_short_and_long_forms_are_the_same(short, long):
    assert contains(short, long) and contains(long, short)


def test_belongs_to_is_not_a_short_form():
    assert not contains("my team's project", "team is")


# Sending


def test_the_same_recording_is_sent_only_once(folder, fake):
    record(folder, 1, b"one")
    record(folder, 2, b"two")
    run.send_new_recordings(folder)
    run.send_new_recordings(folder)
    assert len(fake["sent"]) == 2
    assert fake["waits"] == [7, 7]
    assert 60 / run.WAIT_SECONDS < 10


def test_finished_results_are_saved_if_groq_stops(folder, fake, monkeypatch):
    for number in (1, 2, 3):
        record(folder, number, bytes([number]))
    works = run.transcriber.ask_whisper

    def limited(audio):
        if len(fake["sent"]) == 2:
            request = httpx.Request("POST", "http://test")
            raise groq.RateLimitError("limit", response=httpx.Response(429, request=request), body=None)
        return works(audio)

    monkeypatch.setattr(run.transcriber, "ask_whisper", limited)
    with pytest.raises(run.Stop, match="free limit"):
        run.send_new_recordings(folder)
    assert list(run.read_results(folder)) == [1, 2]

    monkeypatch.setattr(run.transcriber, "ask_whisper", works)
    run.send_new_recordings(folder)
    assert list(run.read_results(folder)) == [1, 2, 3]
    assert len(fake["sent"]) == 3


def test_bad_recordings_are_found_before_sending(folder, fake):
    record(folder, 1, b"one")
    (folder / "recordings" / "02.wav").write_bytes(b"this is an mp3")
    with pytest.raises(run.Stop, match="02.wav is not a WAV"):
        run.send_new_recordings(folder)
    record(folder, 2, b"one")
    with pytest.raises(run.Stop, match="02.wav is a copy of 01.wav"):
        run.send_new_recordings(folder)
    assert fake["sent"] == []


# Change 1: recording a sentence again


def test_new_recording_clears_only_its_own_labels(folder, fake):
    record(folder, 1, b"one")
    record(folder, 2, b"two")
    run.send_new_recordings(folder)
    fill_in(folder, 1, my_label="kept", said_as_written="no")
    fill_in(folder, 2, my_label="unclear", said_as_written="yes")

    record(folder, 1, b"one again")
    run.send_new_recordings(folder)

    results = run.read_results(folder)
    assert (results[1]["my_label"], results[1]["said_as_written"]) == ("", "")
    assert (results[2]["my_label"], results[2]["said_as_written"]) == ("unclear", "yes")
    assert len(fake["sent"]) == 3


# Change 2: said_as_written


def test_no_rows_are_left_out_and_my_label_wins(folder):
    for number in (1, 2, 3):
        record(folder, number, bytes([number]))
    run.send_new_recordings(folder)
    fill_in(folder, 1, auto_label="hidden", said_as_written="no")
    fill_in(folder, 2, auto_label="hidden", said_as_written="yes", my_label="kept")
    fill_in(folder, 3, auto_label="hidden")

    assert run.count_labels(run.read_results(folder)) == {"article": {"kept": 1, "hidden": 1, "unclear": 0}}
    text = run.report(folder)
    assert re.search(r"TOTAL +1 +1 +0", text)
    assert "1 left out" in text
    assert "1 counted, but said_as_written is still empty" in text


def test_wrong_word_in_a_column_is_explained(folder):
    record(folder, 1, b"one")
    run.send_new_recordings(folder)
    fill_in(folder, 1, my_label="hiden")
    with pytest.raises(run.Stop, match="Sentence 1: my_label must be kept, hidden, unclear or empty"):
        run.report(folder)


# Change 4: Excel


@pytest.fixture
def locked(folder):
    """A read only file refuses to be saved, like a file that is open in Excel."""
    record(folder, 1, b"one")
    run.save_results(folder, {})
    path = folder / "results.csv"
    path.chmod(0o444)
    yield path
    path.chmod(0o666)


def test_open_in_excel_is_found_before_sending(folder, fake, locked):
    with pytest.raises(run.Stop, match="Close it in Excel"):
        run.send_new_recordings(folder)
    assert fake["sent"] == []


def test_opened_in_excel_during_a_request_keeps_the_answer(folder, fake, monkeypatch):
    record(folder, 1, b"one")
    run.save_results(folder, {})
    path = folder / "results.csv"

    def whisper(audio):
        path.chmod(0o444)
        return "I built model to predict floods."

    monkeypatch.setattr(run.transcriber, "ask_whisper", whisper)
    monkeypatch.setattr("builtins.input", lambda message: path.chmod(0o666))
    run.send_new_recordings(folder)
    assert run.read_results(folder)[1]["auto_label"] == "kept"


def test_file_saved_by_excel_can_be_read(folder):
    record(folder, 1, b"one")
    run.send_new_recordings(folder)
    fill_in(folder, 1, whisper="I\u2019m a student", my_label="Hidden ")
    text = (folder / "results.csv").read_text(encoding="utf-8-sig")
    (folder / "results.csv").write_bytes(text.encode("cp1252"))
    row = run.read_results(folder)[1]
    assert (row["whisper"], row["my_label"]) == ("I\u2019m a student", "hidden")
