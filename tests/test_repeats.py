"""Repeat requests must never count as answers, and real answers must always count."""

import pytest

from server.interviewer import GREETING, MAX_MESSAGES
from server.repeats import is_repeat_request
from tests.test_turn import fake_ai, send  # noqa: F401


@pytest.mark.parametrize("text", [
    "Sorry, can you repeat that?",
    "I don't understand the question",
    "I don\u2019t understand the question.",
    "What do you mean?",
    "What do you mean by that?",
    "Sorry, I didn't understand. Could you say that again, please?",
    "Can you please repeat the question?",
    "Could you explain the question in simple words?",
    "I do not understand what you mean.",
    "I'm not sure what you mean.",
    "I'm not sure what you're asking.",
    "Can you ask that in a simpler way?",
    "What was the question?",
    "Pardon?",
    "Sorry?",
    "Please repeat.",
    "Can you say it more slowly?",
])
def test_repeat_requests(text):
    assert is_repeat_request(text)


@pytest.mark.parametrize("text", [
    "I repeat each experiment three times",
    "I don't understand recursion very well",
    "I didn't understand the question at first in my exam, but I asked my teacher and then solved it",
    "Can you explain what the team does?",
    "Can you say that in Python I wrote a parser",
    "What do you mean by that? I think I am good at teamwork",
    "I had to repeat a year",
    "Yes",
    "No, sorry",
    "Okay, thank you",
    "Good",
    "I ask my users to explain the problem again",
    "...",
])
def test_real_answers(text):
    assert not is_repeat_request(text)


def interview(total, repeats_before_answer):
    """Act like the web page. repeats_before_answer[n] requests come before answer n."""
    messages, replies, candidate = [], [], []
    answer = 0
    data = send(messages, total).json()
    messages.append({"role": "maya", "text": data["reply"]})
    while not data["done"]:
        repeats = repeats_before_answer.get(answer, 0)
        for text in ["What do you mean?"] * repeats + [f"My answer {answer}"]:
            request = [*messages, {"role": "candidate", "text": text}]
            assert len(request) <= MAX_MESSAGES
            response = send(request, total)
            assert response.status_code == 200, response.text
            data = response.json()
            if data["keep"]:
                messages = [*request, {"role": "maya", "text": data["reply"]}]
            replies.append(data)
            candidate.append(text)
        answer += 1
    return messages, replies, candidate


@pytest.mark.parametrize("plan", [
    {2: 1, 5: 2},          # 3 repeat requests
    {0: 1, 3: 4, 8: 2},    # 7 repeat requests, also before the first and the last answer
    {4: 7},                # 7 on the same question
    {8: 30},               # far too many, just before the goodbye
])
def test_eight_questions_with_repeats_reach_goodbye(fake_ai, plan):  # noqa: F811
    messages, replies, candidate = interview(8, plan)

    answers = [r for r, text in zip(replies, candidate) if text.startswith("My answer")]
    assert [r["question_number"] for r in answers] == [1, 2, 3, 4, 5, 6, 7, 8, 8]
    assert [r["done"] for r in replies] == [False] * (len(replies) - 1) + [True]

    # Five repeats use the AI. The others do not.
    repeats = sum(plan.values())
    assert len(fake_ai) == 9 + min(repeats, 5)
    prompts = [call[0]["content"] for call in fake_ai]
    assert sum("Keep the same question" in p for p in prompts) == min(repeats, 5)
    assert ["say goodbye" in p for p in prompts] == [False] * (len(prompts) - 1) + [True]
    assert sum(not r["keep"] for r in replies) == max(0, repeats - 5)


def test_repeat_keeps_the_question_number(fake_ai):  # noqa: F811
    messages = [
        {"role": "maya", "text": GREETING},
        {"role": "candidate", "text": "I am fine"},
        {"role": "maya", "text": "Tell me about yourself"},
        {"role": "candidate", "text": "Sorry, can you repeat that?"},
    ]
    data = send(messages).json()
    assert (data["question_number"], data["done"], data["keep"]) == (1, False, True)
    assert "Keep the same question" in fake_ai[0][0]["content"]


def test_sixth_repeat_gets_a_kind_reply_with_the_question(fake_ai):  # noqa: F811
    messages = [{"role": "maya", "text": "Hi"}]
    for n in range(6):
        messages.append({"role": "candidate", "text": "What do you mean?"})
        messages.append({"role": "maya", "text": f"Question {n}"})
    data = send(messages[:-1]).json()
    assert "answer as best you can" in data["reply"]
    assert data["reply"].endswith("Question 4")
    assert fake_ai == []


@pytest.mark.parametrize("text", ["One more answer", "What do you mean?"])
def test_nothing_is_accepted_after_the_goodbye(fake_ai, text):  # noqa: F811
    messages, _, _ = interview(1, {1: 1})
    response = send([*messages, {"role": "candidate", "text": text}], 1)
    assert response.status_code == 422
    assert "already finished" in response.text
