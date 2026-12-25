"""Decide if Whisper kept a grammar mistake or hid it. No AI is used here."""

import re

LABELS = ("kept", "hidden", "unclear")

# Short forms with their own spelling. The general endings are below.
SPECIAL = {"can't": "can not", "cannot": "can not", "won't": "will not", "let's": "let us"}
ENDINGS = {"n't": " not", "'m": " am", "'re": " are", "'ve": " have", "'ll": " will", "'d": " would"}
# After these words, 's means "is". After other words it can mean "belongs to", as in "team's".
IS_WORDS = {"he", "she", "it", "that", "this", "there", "here", "what", "who", "where", "how"}


def long_form(word: str) -> str:
    if word in SPECIAL:
        return SPECIAL[word]
    for ending, full in ENDINGS.items():
        if word.endswith(ending):
            return word.removesuffix(ending) + full
    if word.endswith("'s") and word.removesuffix("'s") in IS_WORDS:
        return word.removesuffix("'s") + " is"
    return word


def simplify(text: str) -> str:
    """Remove capitals and punctuation, and write short forms in full."""
    text = text.lower().replace("\u2019", "'")
    return " ".join(long_form(word) for word in re.findall(r"[^\W_]+(?:'[^\W_]+)*", text))


def contains(text: str, part: str) -> bool:
    """Look for whole words only, so "am study" is not found inside "am studying"."""
    return f" {simplify(part)} " in f" {simplify(text)} "


def label(whisper: str, wrong_part: str, correct_part: str) -> str:
    kept, hidden = contains(whisper, wrong_part), contains(whisper, correct_part)
    if kept == hidden:  # neither was found, or both were
        return "unclear"
    return "kept" if kept else "hidden"
