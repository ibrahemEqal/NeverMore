"""Bounded, conversation-scoped lexical retrieval. No external calls."""
import re

MODELS = ('qwen3:14b', 'qwen3:8b', 'qwen3:4b', 'qwen3:1.7b')


def terms(text):
    return {word for word in re.findall(r'\w+', text.casefold())
            if len(word) >= 3 and word not in {'the', 'and', 'what', 'this', 'كيف', 'على', 'اللي', 'كان'}}


def excerpts(text, query, limit):
    if len(text) <= limit:
        return text
    words = terms(query)
    chunks = [text[i:i+700] for i in range(0, len(text), 700)]
    ranked = sorted(range(len(chunks)), key=lambda i: len(words & terms(chunks[i])), reverse=True)
    indices = sorted(ranked[:max(1, (limit-40)//710)])
    return '[Selected excerpts]\n' + '\n…\n'.join(chunks[i] for i in indices)[:limit-22]


def context(history, question, document, deep):
    # History is chronological. Reserve room for recent turns and matching older ones.
    budget = 12000 if deep else 5200
    words = terms(question)
    older = history[:-8]
    scores = [(len(words & terms(row['content'])), i) for i, row in enumerate(older)]
    selected = sorted(i for score, i in sorted(scores, reverse=True)[:3] if score)
    result = []
    for i in selected:
        result.append(dict(older[i], content=excerpts(older[i]['content'], question, budget//4)))
    for row in history[-8:]:
        result.append(dict(row, content=excerpts(row['content'], question, budget//5)))
    current = question
    if document:
        current += '\n\nReference document:\n' + excerpts(document, question, 11000 if deep else 4200)
    return result + [{'role': 'user', 'content': current}]
