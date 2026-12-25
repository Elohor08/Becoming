"""Development categories (DESIGN-SYSTEM.md). Keys are stored; labels are shown."""

CATEGORIES = {
    "career": "Career and Professional Development",
    "education": "Education and Learning",
    "health": "Health and Fitness",
    "finance": "Financial Growth",
    "personal": "Personal Development",
    "spiritual": "Spiritual Growth",
    "relationships": "Relationships and Family",
    "lifestyle": "Lifestyle and Experiences",
    "creativity": "Creativity and Skills",
    "leadership": "Leadership and Impact",
}


def check_categories(values: list[str]) -> list[str]:
    unknown = [value for value in values if value not in CATEGORIES]
    if unknown:
        raise ValueError(f"Unknown category: {', '.join(unknown)}")
    # Keep the order people picked them in, without duplicates.
    return list(dict.fromkeys(values))
