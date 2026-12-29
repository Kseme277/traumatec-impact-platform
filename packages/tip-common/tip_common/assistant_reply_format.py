"""Mise en forme texte assistant — listes lisibles, sans markdown."""

from __future__ import annotations

import re


def _inline(text: str) -> str:
    """Retire le gras/italique/code markdown sans toucher aux identifiants (ex. 2026_Course_Nepal, under_final_validation)."""
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    text = re.sub(r"(?<![\w])__(.+?)__(?![\w])", r"\1", text)
    text = re.sub(r"\*(?!\s)(.+?)(?<!\s)\*", r"\1", text)
    text = re.sub(r"(?<![\w])_(?!\s)(.+?)(?<!\s)_(?![\w])", r"\1", text)
    return re.sub(r"`(.+?)`", r"\1", text)


def normalize_assistant_reply(text: str) -> str:
    """Convertit le markdown courant en texte structuré (puces •, pas de **)."""
    if not text:
        return ""

    lines: list[str] = []
    for raw in text.splitlines():
        stripped = raw.strip()

        if re.match(r"^[-*+]\s+", stripped):
            lines.append("• " + _inline(re.sub(r"^[-*+]\s+", "", stripped)))
            continue

        if re.match(r"^\d+\.\s+", stripped):
            num, rest = re.split(r"\.\s+", stripped, maxsplit=1)
            lines.append(f"{num}. {_inline(rest)}")
            continue

        stripped = re.sub(r"^#{1,6}\s+", "", stripped)
        lines.append(_inline(stripped) if stripped else "")

    return "\n".join(lines).strip()
