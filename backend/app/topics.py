"""Journey topics for Explore → By journey (PRD 18.2).

Journeys have free-text titles, so a journey belongs to a topic when its
title contains one of the topic's words. Growth Circles (Step 9) pick a topic
from this same list.
"""

import re

TOPICS = [
    {"key": "python", "label": "Learning Python", "category": "education", "words": ["python"]},
    {
        "key": "software",
        "label": "Becoming a Software Engineer",
        "category": "career",
        "words": ["software", "developer", "engineer", "frontend", "front-end", "backend", "back-end", "programmer", "programming", "coding", "coder", "full-stack", "fullstack"],
    },
    {"key": "certification", "label": "Preparing for a certification", "category": "education", "words": ["certification", "certificate", "certified", "exam", "exams"]},
    {"key": "business", "label": "Building a business", "category": "career", "words": ["business", "startup", "start-up", "entrepreneur", "founder", "company"]},
    {"key": "speaking", "label": "Improving public speaking", "category": "personal", "words": ["speaking", "speaker", "speech", "presentations", "presenter"]},
    {"key": "saving", "label": "Saving for a financial goal", "category": "finance", "words": ["save", "saving", "savings", "budget", "budgeting", "debt", "invest", "investing", "financial", "financially"]},
    {"key": "reading", "label": "Consistent reading habit", "category": "education", "words": ["reading", "reader", "books", "read"]},
    {"key": "fitness", "label": "Getting fit", "category": "health", "words": ["fit", "fitness", "run", "runner", "running", "marathon", "gym", "strength", "weight"]},
]
TOPIC_KEYS = {t["key"] for t in TOPICS}


def topic_pattern(key: str) -> str:
    topic = next(t for t in TOPICS if t["key"] == key)
    return r"\b(" + "|".join(re.escape(w) for w in topic["words"]) + r")\b"


def topics_of(title: str) -> list[str]:
    title = title.lower()
    return [t["key"] for t in TOPICS if re.search(topic_pattern(t["key"]), title)]
