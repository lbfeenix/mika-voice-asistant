"""Read numeric notation without changing displayed or stored conversation text."""

import json
from functools import lru_cache
from pathlib import Path
import re

DATA_PATH = Path(__file__).resolve().parents[1] / "data/tts-notation.json"
NUMBERS_PATH = Path(__file__).resolve().parents[1] / "data/tts-numbers.cs.json"
NUMBER = r"[+−-]?\d+(?:[.,]\d+)?"
BOUNDARY = r"(?![\w/%°^²³⁻])"
SPACE = r"[^\S\r\n]"


class Notation:
    def __init__(self, language, path=DATA_PATH):
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        self.words = data["languages"][language]
        self.language = language
        self.units = {}
        for unit in data["units"]:
            self.add_unit(unit, "", "")
            if unit.get("prefix", False):
                for prefix in data["prefixes"]:
                    for symbol in prefix["symbols"]:
                        self.add_unit(unit, symbol, prefix[language])
        alternatives = "|".join(re.escape(key) for key in sorted(self.units, key=len, reverse=True))
        alternatives = alternatives or r"(?!)"
        self.atom = rf"(?:{alternatives})(?:\^[−-]?\d+|[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)?"
        self.unit = rf"{self.atom}(?:(?:{SPACE}*[·⋅*/]{SPACE}*|{SPACE}+){self.atom})*{BOUNDARY}"
        self.quantity = rf"{NUMBER}(?:{SPACE}*(?:{self.unit}))?"

    def add_unit(self, unit, symbol, prefix):
        forms = [prefix + value for value in unit[self.language]]
        denominator = prefix + unit["denominator"][self.language]
        record = (forms, denominator, unit.get("time", False))
        for alias in unit["symbols"]:
            self.units[symbol + alias] = record
        # Spoken forms also let range detection recognize written-out units.
        for name in forms + [denominator]:
            self.units[name] = record
        for alias in unit.get("aliases", {}).get(self.language, []):
            self.units[prefix + alias] = record

    def form(self, number):
        value = abs(float(number.replace("−", "-").replace(",", ".")))
        if self.language == "en":
            return 0 if value == 1 else 1
        if "." in number or "," in number:
            return 3
        return 0 if value == 1 else 1 if 2 <= value <= 4 else 2

    def read_unit(self, text, number):
        result = []
        denominator = False
        token = re.compile(rf"(?P<unit>{self.atom})|(?P<operator>[·⋅*/])")
        for match in token.finditer(text):
            if match["operator"]:
                denominator = match["operator"] == "/"
                if not denominator:
                    result.append(self.words["multiplyUnits"])
                continue
            atom = match["unit"]
            power = re.search(r"(?:\^([−-]?\d+)|([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+))$", atom)
            exponent = None
            if power:
                exponent = (power[1] or power[2]).translate(
                    str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁻−", "0123456789--")
                )
                atom = atom[: power.start()]
            forms, per, time = self.units[atom]
            if denominator:
                result.append(self.words["perTime"] if time else self.words["per"])
                result.append(per)
                denominator = False
            else:
                result.append(forms[self.form(number)])
            if exponent is not None:
                result.append(
                    self.words["powers"].get(exponent, self.words["power"] + " " + exponent)
                )
        return " ".join(result)

    def calculation(self, text, start, end):
        # Bound context at punctuation, preserving decimal commas and dots.
        separators = list(re.finditer(r"[;!?\n]|(?<!\d)[.,]|[.,](?!\d)", text))
        left = max((match.end() for match in separators if match.end() <= start), default=0)
        right = min(
            (match.start() for match in separators if match.start() >= end), default=len(text)
        )
        context = text[left:right]
        return bool(
            re.search(r"[=<>≤≥≠≈×÷]", context)
            or re.search(r"\d\s*[+*/]\s*[+−-]?\d", context)
            or any(
                re.match(r"\s*" + re.escape(word) + r"\b", text[end:right], re.I)
                for word in self.words["resultWords"]
            )
            or any(
                re.search(r"\b" + re.escape(word) + r"\b", context, re.I)
                for word in self.words["calculation"]
            )
        )

    def normalize(self, text):
        # Preserve date/version-like numeric chains as a whole, never as subranges.
        protected = []

        def protect(match):
            date = re.fullmatch(
                r"(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})", match[0]
            )
            if not date and self.calculation(text, match.start(), match.end()):
                return match[0]
            protected.append(match[0])
            return f"\ue000{chr(0xE100 + len(protected) - 1)}\ue001"

        text = re.sub(r"(?<!\w)\d+(?:[-/]\d+){2,}(?!\w)", protect, text)
        range_pattern = re.compile(
            rf"(?<![\w.,−+-])(?P<first>{NUMBER})(?:{SPACE}*(?P<unit1>{self.unit}))?"
            rf"{SPACE}*(?P<dash>[-–—]){SPACE}*(?P<second>{NUMBER})(?:{SPACE}*(?P<unit2>{self.unit}))?"
            rf"(?![\w−+-]|[.,]\d)"
        )

        def read_range(match):
            if self.calculation(text, match.start(), match.end()):
                join = self.words["operators"].get("-", match["dash"])
            elif match["unit1"] or match["unit2"] or match["dash"] != "-":
                join = self.words["range"]
            else:
                return match[0]
            first = match["first"] + (" " + match["unit1"] if match["unit1"] else "")
            second = match["second"] + (" " + match["unit2"] if match["unit2"] else "")
            return first + " " + join + " " + second

        text = range_pattern.sub(read_range, text)
        # Multiplication/division/plus are unambiguous between numeric operands.
        binary = re.compile(
            rf"(?P<left>{self.quantity}){SPACE}*(?P<op>[+×*÷/−-]){SPACE}*(?={NUMBER})"
        )

        def read_binary(match):
            if match["op"] == "-" and not self.calculation(text, match.start(), match.end()):
                return match[0]
            return match["left"] + " " + self.words["operators"].get(match["op"], match["op"]) + " "

        text = binary.sub(read_binary, text)
        relation = re.compile(rf"(?P<op>>=|<=|!=|[=<>≤≥≠≈±]){SPACE}*(?=[+−-]?\d)")
        text = relation.sub(
            lambda m: " " + self.words["operators"].get(m["op"], m["op"]) + " ", text
        )
        unit_pattern = re.compile(rf"(?<!\w)(?P<number>{NUMBER}){SPACE}*(?P<unit>{self.unit})")
        text = unit_pattern.sub(
            lambda m: m["number"] + " " + self.read_unit(m["unit"], m["number"]), text
        )
        for index, value in enumerate(protected):
            text = text.replace(f"\ue000{chr(0xE100 + index)}\ue001", value)
        return text

    def protect_periods(self, text):
        # A period after a spoken equation result is sentence punctuation, not an ordinal.
        words = set(self.words["operators"].values()) | {self.words["range"]}
        alternatives = "|".join(
            re.escape(word) for word in sorted(words, key=len, reverse=True) if word
        )
        return re.sub(rf"(?<!\w)((?:{alternatives})\s+\d+)\.(?=\s|$)", r"\1 .", text)


@lru_cache(maxsize=4)
def notation(language, modified, size):
    return Notation(language)


def normalize_notation(text, language):
    if language not in ("cs", "en"):
        return text
    text = normalize_ordinal_ranges(text, language)
    metadata = DATA_PATH.stat()
    return notation(language, metadata.st_mtime_ns, metadata.st_size).normalize(text)


def normalize_ordinal_ranges(text, language, data_path=NUMBERS_PATH):
    """Expand contextual Czech ordinal ranges for both speech engines."""
    if language != "cs":
        return text
    data = json.loads(Path(data_path).read_text(encoding="utf-8"))
    for rule in data.get("ordinalRanges", []):
        following = data[rule["followingKey"]]
        forms = data[rule["formsKey"]]
        if not following or not forms or not rule["separators"]:
            continue
        words = "|".join(re.escape(word) for word in following)
        separators = "|".join(re.escape(separator) for separator in rule["separators"])
        pattern = (
            rf"(?<![\w.,])(\d{{1,2}})\.{SPACE}*({separators}){SPACE}*(\d{{1,2}})\."
            rf"(?={SPACE}+(?:{words})\b)"
        )

        def expand(match):
            first, second = int(match[1]), int(match[3])
            if not (1 <= first <= len(forms) and 1 <= second <= len(forms)):
                return match[0]
            separator = rule["separators"][match[2].casefold()]
            return forms[first - 1] + " " + separator + " " + forms[second - 1]

        text = re.sub(pattern, expand, text, flags=re.IGNORECASE)
    return text


def protect_math_periods(text, language):
    metadata = DATA_PATH.stat()
    return notation(language, metadata.st_mtime_ns, metadata.st_size).protect_periods(text)
