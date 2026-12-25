"""Decide if a message only asks Maya to repeat or explain her question."""

import re

MAX_WORDS = 15  # A longer message is always a real answer.

# What the candidate may point at: "repeat THE QUESTION", "I don't understand WHAT YOU MEAN".
THING = (
    r"(?:that|this|it|you|(?:the|your|this|that)(?: \w+)? (?:question|part|word)"
    r"|what (?:you|that|this|it) (?:said|say|mean|means|meant|asked|are asking|just said))"
)
SIMPLER = r"in (?:a )?(?:simpler|simple|easier|other|different) (?:way|words)"
CAN_YOU = r"(?:(?:can|could|would|will) you (?:please |just |maybe )*)?"

REQUESTS = "|".join([
    rf"{CAN_YOU}(?:repeat|rephrase|explain|clarify)(?: {THING})?",
    rf"{CAN_YOU}(?:say|ask) {THING} (?:again|differently|(?:more )?(?:simply|slowly)|{SIMPLER})",
    rf"(?:can|could|may) i (?:please )?(?:hear|have) {THING} again",
    r"what do you mean(?: by \w+(?: \w+){0,3})?",
    r"what does \w+(?: \w+){0,3} mean",
    r"what (?:did you (?:say|ask)|was that|(?:is|was) (?:the|your) question)",
    rf"i (?:do|did|can|could) not (?:really |quite |fully )?(?:understand|get|catch|hear|follow)(?: {THING})?",
    rf"i (?:am not sure|do not know) (?:i understand(?: {THING})?|what (?:you|that|it) (?:mean|means|are asking))",
    rf"{THING} (?:is|was) not clear",
    r"come again|one more time|once more",
])

POLITE = (
    r"sorry|i am sorry|pardon|pardon me|excuse me|please|again|maya|um|uh|oh|ok|okay|hmm|well|but|and|so"
    r"|hi|hello|yes|no|wait|actually|thanks|thank you|for me"
    rf"|(?:more )?(?:simply|slowly|clearly)|{SIMPLER}"
)

# The whole message must be requests and polite words, with nothing else. This keeps real
# answers safe, for example "I repeat each experiment three times".
ONLY_REQUESTS = re.compile(rf"(?:(?:{POLITE}) )*(?:{REQUESTS})(?: (?:{POLITE}|{REQUESTS}))*")

# Alone, these also mean "I did not hear you".
SHORT = {"sorry", "pardon", "pardon me", "excuse me", "what", "huh", "sorry what"}


def is_repeat_request(text: str) -> bool:
    # Speech to text may write "don't" or "do not", with straight or curly apostrophes.
    text = text.lower().replace("\u2019", "'")
    text = text.replace("can't", "can not").replace("cannot", "can not").replace("n't", " not")
    text = text.replace("i'm", "i am").replace("you're", "you are")
    words = re.findall(r"\w+", text)
    if not words or len(words) > MAX_WORDS:
        return False
    text = " ".join(words)
    return text in SHORT or ONLY_REQUESTS.fullmatch(text) is not None
