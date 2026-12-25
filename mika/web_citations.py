"""Keep known web citations in message metadata and out of the answer text."""

import re
import json


# Even an incomplete link can turn out to be a citation once its annotation arrives.
POSSIBLE_LINK = re.compile(
    r"(?:\([ \t]*)?(?:\[[^\]\n]*(?:\Z|\](?:\Z|\())|"
    r"(?<!\w)<?(?:https?://|(?:h|ht|htt|https?|https?:|https?:/)\Z)|<\Z)|"
    r"\([ \t]*\Z",
    re.IGNORECASE,
)
SOURCE_HEADING = re.compile(
    r"(?im)^[ \t]*(?:#{1,6}[ \t]+)?\**(?:sources|zdroje):?\**:?[ \t]*(?:\n|\Z)"
)


def citation_url(annotation):
    return annotation.get("url_citation", annotation).get("url")


def web_stream_prefix(text):
    cutoff = min(
        (
            match.start()
            for pattern in (POSSIBLE_LINK, SOURCE_HEADING)
            if (match := pattern.search(text))
        ),
        default=len(text),
    )
    prefix = text[:cutoff].rstrip()
    if prefix.endswith((".", "!", "?", "…")) and len(prefix) < cutoff:
        # A separator lets the speech parser confirm the preceding sentence boundary.
        return text[: len(prefix) + 1]
    return prefix


def web_answer_text(text, urls, profile):
    urls = sorted({url for url in urls if isinstance(url, str) and url}, key=len, reverse=True)
    if not urls:
        return text

    address = "(?:" + "|".join(map(re.escape, urls)) + ")"
    address += r"(?:[?&]utm_source=chatgpt\.com)?"
    link = rf"\[[^\]\n]*\]\(<?{address}>?(?:[ \t]+\"[^\"\n]*\")?\)"
    bare = rf"(?:<{address}>|(?<![\w/=?&]){address}(?=$|[\s)\]>]|[.,;:!?](?=$|[\s)\]>])))"
    citation = rf"(?:{link}|{bare})"
    group = rf"{citation}(?:[ \t]*[,;]?[ \t]*{citation})*"
    pattern = re.compile(rf"\([ \t]*{group}[ \t]*\)|{group}")

    def clean_line(line):
        if not pattern.search(line):
            return line
        line = pattern.sub("", line).rstrip()
        line = re.sub(r"(?<=\S)[ \t]+(?=[.,;:!?])", "", line)
        return "" if re.fullmatch(r"[ \t]*(?:[-*+.,;:!?]|\d+[.)])?", line) else line

    cleaned = "\n".join(clean_line(line) for line in text.split("\n"))
    if cleaned == text:
        return text
    cleaned = re.sub(
        r"(?im)^[ \t]*(?:#{1,6}[ \t]+)?\**(?:sources|zdroje):?\**:?[ \t]*\n?\s*\Z",
        "",
        cleaned,
    ).rstrip()
    if cleaned:
        return cleaned
    return (
        "See the sources below."
        if (profile or {}).get("language") == "English"
        else "Odkazy jsou pod odpovědí."
    )


def research_citations(result):
    """Use the evidence URLs returned by the Last30days structured report."""
    try:
        data = json.loads(result)
    except (TypeError, ValueError):
        return []
    if not isinstance(data, dict):
        return []
    return [
        {"url": item["url"], "title": item.get("title", "")}
        for item in data.get("results", [])
        if isinstance(item, dict) and isinstance(item.get("url"), str) and citation_url(item)
    ]
