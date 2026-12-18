"""Restricted text artifact protocol: plain UTF-8 files, never executable tools."""

import json
import re

INSTRUCTIONS = """ If the user asks for a downloadable TXT, Markdown, CSV or JSON file,
return its full content in a separate block with the exact header ````file:filename.csv (or .txt, .md, .json),
a newline, the content and a closing line of ````. Four backticks allow ordinary code fences inside.
The application saves the block as a file after the response completes and adds a real download link.
Do not invent sandbox or local paths or links. Use at most 4 files, simple filenames without directories
and UTF-8 content. JSON must be valid JSON. Use this format only for explicitly requested files,
not ordinary code examples. Files are only written; no code is executed.
You have no image generator or PDF/DOCX converter available."""


def generated_files(text):
    results = []
    matches = list(
        re.finditer(r"^(`{3,})file:([^\r\n]+)\r?\n([\s\S]*?)^\1[ \t]*\r?$", text, re.MULTILINE)
    )
    if len(matches) != len(re.findall(r"^`{3,}file:", text, re.MULTILINE)):
        raise ValueError("The model did not complete all file blocks; files were not saved.")
    for match in matches:
        name, content = match.group(2).strip(), match.group(3)
        if not re.fullmatch(r"[^/\\\x00-\x1f]{1,170}\.(?:txt|md|csv|json)", name, re.IGNORECASE):
            raise ValueError("The model returned an unsupported output filename.")
        data = content.encode("utf-8")
        if not 0 < len(data) <= 1024 * 1024 or len(results) >= 4:
            raise ValueError("The output exceeded the allowed file size or file count.")
        suffix = name.rsplit(".", 1)[1].lower()
        if suffix == "json":
            try:
                json.loads(
                    content, parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value))
                )
            except ValueError:
                raise ValueError(
                    "The model did not create a valid JSON file. Ask for a correction."
                ) from None
        mime = {
            "txt": "text/plain",
            "md": "text/markdown",
            "csv": "text/csv",
            "json": "application/json",
        }[suffix]
        results.append(
            {"name": name, "mime": mime, "kind": "text", "data": data, "text_content": None}
        )
    if "```file:" in text and not results:
        raise ValueError("The model did not complete the file block; the file was not saved.")
    return results
