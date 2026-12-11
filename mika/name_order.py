"""Sort names with special characters before digits and letters."""

import re
import unicodedata


def name_sort_key(name):
    parts = []
    for token in re.findall(r"\d+|\D", unicodedata.normalize("NFD", name).casefold()):
        if token.isdecimal():
            digits = "".join(str(unicodedata.decimal(char)) for char in token).lstrip("0") or "0"
            # Compare digit counts first so text-based sorting also orders numbers by value.
            parts.append(f"1{len(digits):010d}{digits}")
        elif token.isalpha():
            parts.append("2" + token)
        elif not unicodedata.category(token).startswith("M"):
            parts.append("0" + token)
    return "".join(parts)
