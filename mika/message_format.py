"""ICU MessageFormat named arguments and nested select expressions for editable speech."""

import re


def parse_message(text):
    """Parse the supported ICU subset, including apostrophe escaping and required other."""
    if not isinstance(text, str) or len(text) > 40039:
        raise ValueError("Invalid message template length.")
    position = 0

    def whitespace():
        nonlocal position
        while position < len(text) and text[position].isspace():
            position += 1

    def token():
        nonlocal position
        whitespace()
        match = re.match(r"[a-zA-Z_][a-zA-Z0-9_]*", text[position:])
        if not match:
            raise ValueError("Expected an ICU argument or selector name.")
        position += len(match[0])
        whitespace()
        return match[0]

    def message(nested=False, depth=0):
        nonlocal position
        if depth > 12:
            raise ValueError("ICU templates may nest at most 12 levels.")
        nodes, literal = [], ""
        while position < len(text):
            char = text[position]
            if char == "'":
                if text[position : position + 2] == "''":
                    literal += "'"
                    position += 2
                    continue
                if position + 1 < len(text) and text[position + 1] in "{}":
                    position += 1
                    while position < len(text):
                        if text[position : position + 2] == "''":
                            literal += "'"
                            position += 2
                        elif text[position] == "'":
                            position += 1
                            break
                        else:
                            literal += text[position]
                            position += 1
                    continue
            if char == "}":
                if not nested:
                    raise ValueError("Unexpected closing brace in ICU template.")
                position += 1
                if literal:
                    nodes.append(literal)
                return nodes
            if char != "{":
                literal += char
                position += 1
                continue
            if literal:
                nodes.append(literal)
                literal = ""
            position += 1
            name = token()
            if position < len(text) and text[position] == "}":
                position += 1
                nodes.append((name, None))
                continue
            if position >= len(text) or text[position] != ",":
                raise ValueError("Unclosed ICU argument.")
            position += 1
            if token() != "select":
                raise ValueError("Only ICU named arguments and select are supported.")
            if name not in ("assistantGender", "userGender"):
                raise ValueError("ICU select requires assistantGender or userGender.")
            if position >= len(text) or text[position] != ",":
                raise ValueError("Expected a comma after ICU select.")
            position += 1
            branches = {}
            whitespace()
            while position < len(text) and text[position] != "}":
                key = token()
                if key not in ("female", "male", "other") or key in branches:
                    raise ValueError("Use unique female, male and other ICU selectors.")
                if position >= len(text) or text[position] != "{":
                    raise ValueError("Expected a braced ICU select branch.")
                position += 1
                branches[key] = message(True, depth + 1)
                whitespace()
            if position >= len(text) or "other" not in branches:
                raise ValueError("ICU select requires a closing brace and an other branch.")
            position += 1
            nodes.append((name, branches))
        if nested:
            raise ValueError("Unclosed ICU select branch.")
        if literal:
            nodes.append(literal)
        return nodes

    return message()


def message_arguments(text, selectors=None):
    result = set()

    def visit(nodes):
        for node in nodes:
            if isinstance(node, str):
                continue
            name, branches = node
            result.add(name)
            selected = branches or {}
            if branches is not None and selectors is not None:
                selected = {"selected": branches.get(selectors.get(name), branches["other"])}
            for branch in selected.values():
                visit(branch)

    visit(parse_message(text))
    return result


def message_values(settings):
    gender = {"feminine": "female", "masculine": "male"}
    return {
        "assistantGender": gender.get(settings.get("assistantGender"), "female"),
        "userGender": gender.get(settings.get("profileGender"), "male"),
        "assistant": settings.get("assistantName", ""),
        "user": settings.get("profileName") or settings.get("profileDisplayName", ""),
    }


def normalize_gender_template(text):
    """Preserve binary forms and replace legacy other wording with a technical fallback."""

    def serialize(nodes):
        parts = []
        for node in nodes:
            if isinstance(node, str):
                escaped = node.replace("'", "''")
                brace = re.search(r"[{}]", escaped)
                parts.append(
                    escaped[: brace.start()] + "'" + escaped[brace.start() :] + "'"
                    if brace
                    else escaped
                )
                continue
            name, branches = node
            if branches is None:
                parts.append("{" + name + "}")
                continue
            female = serialize(branches.get("female", branches["other"]))
            male = serialize(branches.get("male", branches["other"]))
            if female == male:
                parts.append(male)
            else:
                parts.append(
                    "{"
                    + name
                    + ", select, female {"
                    + female
                    + "} male {"
                    + male
                    + "} other {"
                    + male
                    + "}}"
                )
        return "".join(parts)

    nodes = parse_message(text)
    if not any(not isinstance(node, str) and node[1] is not None for node in nodes):
        return text
    return serialize(nodes)


def format_message(text, settings, arguments=None):
    values = {**message_values(settings), **(arguments or {})}

    def render(nodes):
        return "".join(
            node
            if isinstance(node, str)
            else render(node[1].get(values.get(node[0]), node[1]["other"]))
            if node[1] is not None
            else str(values.get(node[0], "{" + node[0] + "}"))
            for node in nodes
        )

    return render(parse_message(text))
