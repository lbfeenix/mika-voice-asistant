"""Bounded local attachment validation and Responses input construction."""

import base64
import binascii
import io
from pathlib import PurePosixPath
import zipfile
from xml.etree import ElementTree
from mika.config_defaults import load_defaults

MIMES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
    ".json": "application/json",
}


def decode_attachments(items, limits=None):
    if items is None:
        return []
    limits = limits if limits is not None else load_defaults()["settings"]
    max_file, max_total = (
        limits["attachmentMaxFileMiB"] * 1048576,
        limits["attachmentMaxTotalMiB"] * 1048576,
    )
    if not isinstance(items, list) or len(items) > limits["attachmentMaxFiles"]:
        raise ValueError("Too many attachments for the configured files-per-question limit.")
    result, total, text_total = [], 0, 0
    for item in items:
        if (
            not isinstance(item, dict)
            or not isinstance(item.get("name"), str)
            or not isinstance(item.get("data"), str)
        ):
            raise ValueError("Invalid attachment.")
        name = item["name"].replace("\\", "/").split("/")[-1]
        if not name or len(name) > 180 or any(ord(c) < 32 for c in name):
            raise ValueError("Invalid attachment filename (maximum 180 characters).")
        suffix = PurePosixPath(name).suffix.lower()
        if suffix not in MIMES:
            raise ValueError(
                "Supported formats are PNG, JPG, WebP, PDF, DOCX, TXT, MD, CSV and JSON."
            )
        if len(item["data"]) > (max_file + 2) // 3 * 4:
            raise ValueError("A file exceeds the configured attachment size limit.")
        try:
            data = base64.b64decode(item["data"], validate=True)
        except (ValueError, binascii.Error):
            raise ValueError("Corrupt attachment data.") from None
        total += len(data)
        if not 0 < len(data) <= max_file or total > max_total:
            raise ValueError("Attachments exceed the configured per-file or combined size limit.")
        text = None
        if suffix in (".png", ".jpg", ".jpeg", ".webp"):
            valid = (
                data.startswith(b"\x89PNG\r\n\x1a\n")
                if suffix == ".png"
                else data.startswith(b"\xff\xd8\xff")
                if suffix in (".jpg", ".jpeg")
                else data[:4] == b"RIFF" and data[8:12] == b"WEBP"
            )
            if not valid:
                raise ValueError("The file does not match the selected image format.")
            kind = "image"
        elif suffix == ".pdf":
            if not data.startswith(b"%PDF-"):
                raise ValueError("The file is not a valid PDF.")
            kind = "pdf"
        elif suffix == ".docx":
            try:
                with zipfile.ZipFile(io.BytesIO(data)) as archive:
                    info = archive.getinfo("word/document.xml")
                    if info.file_size > 2 * 1024 * 1024:
                        raise ValueError("The DOCX document contains too much text.")
                    xml = archive.read(info)
                if b"<!DOCTYPE" in xml.upper() or b"<!ENTITY" in xml.upper():
                    raise ValueError("Unsupported DOCX document content.")
                root = ElementTree.fromstring(xml)
                ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
                text = "\n".join(
                    "".join(p.itertext())
                    if not p.findall(".//w:t", ns)
                    else "".join(t.text or "" for t in p.findall(".//w:t", ns))
                    for p in root.findall(".//w:p", ns)
                )
            except (zipfile.BadZipFile, KeyError, ElementTree.ParseError, RuntimeError):
                raise ValueError("Could not read the DOCX document; try PDF or TXT.") from None
            kind = "text"
        else:
            try:
                text = data.decode("utf-8-sig")
            except UnicodeDecodeError:
                raise ValueError("Text attachments must use UTF-8 encoding.") from None
            if "\x00" in text:
                raise ValueError("The text attachment contains binary data.")
            kind = "text"
        if text is not None:
            text_total += len(text)
            if (
                not text.strip()
                or len(text) > limits["attachmentMaxTextChars"]
                or text_total > limits["attachmentMaxTotalTextChars"]
            ):
                raise ValueError("Attachment text is empty or exceeds the configured text limits.")
        result.append(
            {"name": name, "mime": MIMES[suffix], "kind": kind, "data": data, "text_content": text}
        )
    return result


def model_input(history, load, limits=None):
    limits = limits if limits is not None else load_defaults()["settings"]
    result, total, text_total = [], 0, 0
    for message in history:
        attachments = message.get("attachments", []) if message["role"] == "user" else []
        if not attachments:
            result.append({"role": message["role"], "content": message["content"]})
            continue
        content = [{"type": "input_text", "text": message["content"]}]
        for metadata in attachments:
            item = load(metadata["id"])
            total += len(item["data"])
            if total > limits["contextAttachmentMiB"] * 1048576:
                raise ValueError(
                    "Context attachments exceed the configured size limit. Reduce context or use smaller files."
                )
            if item["kind"] == "text":
                text_total += len(item["text_content"])
                if text_total > limits["contextAttachmentTextChars"]:
                    raise ValueError(
                        "Context attachment text exceeds the configured text limit. Reduce context or start a new conversation."
                    )
                content.append(
                    {
                        "type": "input_text",
                        "text": "Attachment content: "
                        + item["name"]
                        + ":\n"
                        + item["text_content"],
                    }
                )
            else:
                url = (
                    "data:"
                    + item["mime"]
                    + ";base64,"
                    + base64.b64encode(item["data"]).decode("ascii")
                )
                content.append(
                    {"type": "input_image", "image_url": url, "detail": "high"}
                    if item["kind"] == "image"
                    else {"type": "input_file", "filename": item["name"], "file_data": url}
                )
        result.append({"role": message["role"], "content": content})
    return result
