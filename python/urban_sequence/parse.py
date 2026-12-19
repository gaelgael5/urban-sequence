"""Parseur Mermaid ``sequenceDiagram`` en LECTURE SEULE pour les
hôtes Python (Ossie-studio : validation avant publication, primitives
MCP).

``parse(mermaid, extend=None)`` rend le même modèle que
``getModel()`` côté TypeScript (contrat, section ``modele``), en
structures Python simples (dicts JSON-compatibles). Pas de
réécriture : le composant TypeScript reste le seul à écrire du
Mermaid.

Parité : la grammaire, l'ordre de classification des lignes et la
génération d'identifiants (FNV-1a sur « kind:ligne:contenu », base36,
6 caractères) sont strictement alignés sur ``src/model/parse.ts`` et
``src/model/ids.ts`` — un test compare les modèles JSON des deux
parseurs sur les fixtures partagées (``test/fixtures/roundtrip``).

Identifiants générés : DÉTERMINISTES pour un texte donné (deux
lectures rendent les mêmes identifiants), mais recalculés si le texte
change. Un hôte ne référence durablement que des identifiants
présents dans le texte (commentaires ``%% @id``) ; ceux générés ici
n'y sont pas écrits. Un identifiant en double dans le texte est
régénéré pour la seconde occurrence, comme côté TypeScript.
"""

from __future__ import annotations

import re
from typing import Any, NamedTuple

__all__ = ["UrbanSequenceError", "parse"]


class UrbanSequenceError(Exception):
    """Erreur typée du contrat : ``code`` stable, ``line`` 1-based
    quand elle est connue (PARSE_ERROR), message libre."""

    def __init__(self, code: str, message: str, line: int | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.line = line


_HEADER_RE = re.compile(r"^\s*sequenceDiagram\s*$")
_COMMENT_RE = re.compile(r"^\s*%%")
_ID_COMMENT_RE = re.compile(r"^(\s*)%%\s*@(\S+)\s*$")
_END_RE = re.compile(r"^\s*end\s*$")
_BOX_RE = re.compile(r"^\s*box(\s|$)", re.IGNORECASE)
_AUTONUMBER_RE = re.compile(r"^(\s*)autonumber(?:\s+(\d+)(?:\s+(\d+))?)?\s*$")
_BLOCK_OPEN_RE = re.compile(
    r"^(\s*)(alt|opt|loop|par|critical|break|rect)"
    r"(?:\s+((?:\S(?:.*\S)?)?))?\s*$")
_BRANCH_RE = re.compile(
    r"^(\s*)(else|and|option)(?:\s+((?:\S(?:.*\S)?)?))?\s*$")

# Participants, notes et messages se lisent en temps linéaire (aligné
# sur parse.ts). Leur grammaire reste celle des anciennes expressions,
# gardées comme référence dans python/tests/test_parse_linear.py :
#   participant  ^(\s*)(participant|actor)\s+(.+?)(@\{[^}]*\})?
#                (?:\s+as\s+(.+?))?\s*$
#   note         ^((\s*)note\s+(left of|right of|over)\s+(.+?))
#                \s*:\s?([^\r]*)\r?$   (casse indifférente)
#   message      ^((\s*)(.+?)\s*(-->>|->>|-->|->|--x|-x|--\)|-\))
#                \s*([+-]?)\s*(.+?))\s*:\s?([^\r]*)\r?$
# Un moteur à retour arrière y essayait toutes les façons de répartir
# une longue suite de blancs entre ces groupes : une ligne piégée
# bloquait la lecture plusieurs minutes. Les fonctions ci-dessous
# rendent les mêmes groupes, dans le même ordre, en un seul passage.
_SPACES_RE = re.compile(r"\s*")
_PARTICIPANT_HEAD_RE = re.compile(r"(\s*)(participant|actor)(\s+)")
_NOTE_HEAD_RE = re.compile(
    r"(\s*)note\s+(left of|right of|over)(\s+)", re.IGNORECASE)
# l'ordre des flèches va du plus long au plus court (cf. parse.ts)
_ARROW_RE = re.compile(r"-->>|->>|-->|->|--x|-x|--\)|-\)")
_SPACE_OR_AT_RE = re.compile(r"[\s@]")


class _ParticipantLine(NamedTuple):
    indent: str
    keyword: str
    alias: str
    config: str | None
    label: str | None


class _NoteLine(NamedTuple):
    left: str
    indent: str
    position: str
    participants: str
    text: str


class _MessageLine(NamedTuple):
    left: str
    indent: str
    source: str
    arrow: str
    activation: str
    target: str
    label: str


def _skip_spaces(raw: str, start: int) -> int:
    """Premier index à partir de ``start`` qui n'est pas un blanc."""
    found = _SPACES_RE.match(raw, start)
    assert found is not None  # \s* trouve toujours
    return found.end()


def _spaces_before(raw: str, end: int) -> int:
    """Début de la suite de blancs qui finit juste avant ``end``."""
    return len(raw[:end].rstrip())


class _Colons:
    r"""Les « : » qui peuvent ouvrir le texte d'une note ou d'un message.

    Le texte (``\s?([^\r]*)\r?$``) ne contient pas de ``\r``, sauf un
    ``\r`` final : un « : » ne convient que s'il suit le dernier ``\r``
    qui n'est pas en fin de ligne, ou s'il le précède juste (``\s?``
    prend alors ce ``\r``). Aligné sur parse.ts : un fichier CRLF
    classe ses messages et notes comme un fichier LF.
    """

    def __init__(self, raw: str) -> None:
        self.cr = raw.rfind("\r", 0, max(len(raw) - 1, 0))
        last = raw.rfind(":")
        if last > self.cr:
            self.last = last
        elif self.cr >= 1 and raw[self.cr - 1] == ":":
            self.last = self.cr - 1
        else:
            self.last = -1

    def first_from(self, raw: str, start: int) -> int:
        if self.cr - 1 >= max(start, 0) and raw[self.cr - 1] == ":":
            return self.cr - 1
        return raw.find(":", max(start, self.cr + 1))


def _text_after(raw: str, colon: int) -> str:
    r"""``\s?([^\r]*)\r?$`` après le « : » choisi."""
    start = colon + 1
    if start < len(raw) and raw[start].isspace():
        start += 1
    end = len(raw) - 1 if raw.endswith("\r") else len(raw)
    return raw[start:end]


def _match_note(raw: str) -> _NoteLine | None:
    head = _NOTE_HEAD_RE.match(raw)
    if head is None:
        return None
    colons = _Colons(raw)
    start = head.end()
    if colons.last > start:
        # (.+?) s'arrête aux blancs qui précèdent le premier « : » utile
        colon = colons.first_from(raw, start + 1)
        end = max(start + 1, _spaces_before(raw, colon))
    elif colons.last == start and len(head.group(3)) >= 2:
        # le « : » suit les blancs : (.+?) prend le dernier de ces blancs
        start -= 1
        colon = end = colons.last
    else:
        return None
    return _NoteLine(raw[:end], head.group(1), head.group(2),
                     raw[start:end], _text_after(raw, colon))


def _match_message(raw: str) -> _MessageLine | None:
    colons = _Colons(raw)
    if colons.last < 0:
        return None
    indent = _skip_spaces(raw, 0)
    # la première flèche qui laisse au moins un caractère de cible
    # avant le dernier « : » utile
    arrow = _ARROW_RE.search(raw, indent + 1, colons.last - 1)
    if arrow is not None:
        source = indent
        source_end = max(indent + 1, _spaces_before(raw, arrow.start()))
    else:
        # pas de source : (\s*) rend son dernier blanc à (.+?)
        arrow = (_ARROW_RE.match(raw, indent, colons.last - 1)
                 if indent >= 1 else None)
        if arrow is None:
            return None
        source = indent - 1
        source_end = indent
    after = _skip_spaces(raw, arrow.end())
    sign = raw[after] if after < len(raw) and raw[after] in "+-" else ""
    target = _skip_spaces(raw, after + 1) if sign else after
    # pas de cible avant le « : » : (.+?) reprend le blanc ou le signe
    # qui le précède
    target = min(target, colons.last - 1)
    activation = sign if target > after else ""
    colon = colons.first_from(raw, target + 1)
    end = max(target + 1, _spaces_before(raw, colon))
    return _MessageLine(raw[:end], raw[:source], raw[source:source_end],
                        arrow.group(), activation, raw[target:end],
                        _text_after(raw, colon))


def _label_after_as(raw: str, at: int, last: int) -> str | None:
    """Le libellé si ``as`` suivi d'un blanc et d'au moins un caractère
    commence en ``at`` ; ``last`` est la fin du dernier non-blanc."""
    if (not raw.startswith("as", at) or at + 3 >= len(raw)
            or not raw[at + 2].isspace()):
        return None
    label = _skip_spaces(raw, at + 2)
    # que des blancs après « as » : (.+?) prend le dernier
    return raw[label:last] if label < last else raw[-1]


def _match_participant(raw: str) -> _ParticipantLine | None:
    head = _PARTICIPANT_HEAD_RE.match(raw)
    if head is None:
        return None
    indent, keyword = head.group(1), head.group(2)
    alias = head.end()
    if alias == len(raw):
        # que des blancs après le mot-clé : (.+?) prend le dernier
        if len(head.group(3)) < 2:
            return None
        return _ParticipantLine(indent, keyword, raw[-1], None, None)
    last = len(raw.rstrip())
    # l'alias (au moins un caractère) s'arrête au premier endroit d'où
    # la suite se lit : « @{…} » puis « as … » ou des blancs, une suite
    # de blancs puis « as … », ou les blancs de fin
    closing = -2  # -2 : pas encore cherchée, -1 : aucune
    after_config: dict[int, tuple[bool, str | None]] = {}
    pos = alias + 1
    while pos < last:
        stop = _SPACE_OR_AT_RE.search(raw, pos, last)
        if stop is None:
            break
        pos = stop.start()
        if raw[pos] != "@":
            run_end = _skip_spaces(raw, pos)
            label = _label_after_as(raw, run_end, last)
            if label is not None:
                return _ParticipantLine(indent, keyword, raw[alias:pos],
                                        None, label)
            pos = run_end
            continue
        if pos + 1 < len(raw) and raw[pos + 1] == "{":
            if closing == -2 or 0 <= closing < pos + 2:
                closing = raw.find("}", pos + 2)
            if closing >= 0:
                if closing not in after_config:
                    after = closing + 1
                    if after == last:
                        after_config[closing] = (True, None)
                    elif raw[after].isspace():
                        label = _label_after_as(
                            raw, _skip_spaces(raw, after), last)
                        after_config[closing] = (label is not None, label)
                    else:
                        after_config[closing] = (False, None)
                fits, label = after_config[closing]
                if fits:
                    return _ParticipantLine(indent, keyword,
                                            raw[alias:pos],
                                            raw[pos:closing + 1], label)
        pos += 1
    return _ParticipantLine(indent, keyword, raw[alias:last], None, None)


_BRANCH_PARENT = {"else": "alt", "and": "par", "option": "critical"}

_ARROW_KIND = {
    "->": "solid",
    "-->": "dotted",
    "->>": "solid-arrow",
    "-->>": "dotted-arrow",
    "-x": "solid-cross",
    "--x": "dotted-cross",
    "-)": "solid-async",
    "--)": "dotted-async",
}

_ID_PREFIX = {"message": "m", "note": "n", "block": "b"}


_ENTITY_RE = re.compile(r"#(\d{1,7});")


def _decode_entities(text: str) -> str:
    """Décode les codes numériques Mermaid (``#59;`` → ``;``), comme
    le parseur TypeScript (src/model/text.ts)."""

    def replace(match: re.Match) -> str:
        code = int(match.group(1))
        return chr(code) if 0 < code <= 0x10FFFF else match.group(0)

    return _ENTITY_RE.sub(replace, text)


def _fnv1a(text: str) -> int:
    value = 0x811C9DC5
    for byte in text.encode("utf-8"):
        value ^= byte
        value = (value * 0x01000193) & 0xFFFFFFFF
    return value


_B36 = "0123456789abcdefghijklmnopqrstuvwxyz"


def _base36(number: int) -> str:
    if number == 0:
        digits = "0"
    else:
        parts: list[str] = []
        while number:
            parts.append(_B36[number % 36])
            number //= 36
        digits = "".join(reversed(parts))
    return digits.rjust(7, "0")[-6:]


def _generate_id(kind: str, seen: set[str], seed: str) -> str:
    prefix = _ID_PREFIX[kind]
    base = f"{prefix}:{seed}"
    attempt = 0
    while True:
        source = base if attempt == 0 else f"{base}#{attempt}"
        candidate = f"{prefix}-{_base36(_fnv1a(source))}"
        if candidate not in seen:
            seen.add(candidate)
            return candidate
        attempt += 1


def _normalize_extend(extend: dict | None) -> dict:
    items: dict[str, Any] = {}
    if isinstance(extend, dict):
        raw_items = extend.get("items")
        if isinstance(raw_items, dict):
            for key, entry in raw_items.items():
                if isinstance(entry, dict):
                    items[key] = entry
                else:
                    items[key] = {"value": entry}
    return items


def _diagram_extend(extend: dict | None) -> dict:
    """Entrée d'annexe du diagramme entier (``diagram``) — même
    traitement que ``normalizeExtend`` côté TypeScript."""
    if not isinstance(extend, dict):
        return {}
    diagram = extend.get("diagram")
    if diagram is None:
        return {}
    if isinstance(diagram, dict):
        return dict(diagram)
    return {"value": diagram}


def parse(mermaid: str, extend: dict | None = None) -> dict:
    """Lit un ``sequenceDiagram`` Mermaid → modèle du contrat.

    Rend ``{"autonumber", "participants", "items", "extend"}`` — la
    même forme que ``getModel()`` côté TypeScript (``extend`` : entrée
    d'annexe du diagramme entier, avec ses références vers des objets
    de l'hôte). Lève ``UrbanSequenceError`` avec ``code``
    ``NOT_SEQUENCE`` ou ``PARSE_ERROR`` (et ``line``).
    """

    if mermaid.strip() == "":
        raise UrbanSequenceError(
            "NOT_SEQUENCE", "texte vide : pas de sequenceDiagram")

    lines = mermaid.split("\n")
    if len(lines) > 1 and lines[-1] == "":
        lines.pop()

    # --- en-tête : blancs et commentaires admis avant sequenceDiagram
    header_index = -1
    for i, line in enumerate(lines):
        if _HEADER_RE.match(line):
            header_index = i
            break
        if line.strip() == "" or _COMMENT_RE.match(line):
            continue
        raise UrbanSequenceError(
            "NOT_SEQUENCE",
            f"la ligne {i + 1} n'est pas « sequenceDiagram »",
            i + 1)
    if header_index == -1:
        raise UrbanSequenceError(
            "NOT_SEQUENCE", "aucune ligne « sequenceDiagram »")

    # --- corps : même machine à états que src/model/parse.ts --------
    seen_ids: set[str] = set()
    root: list[dict] = []
    container_stack: list[list[dict]] = [root]
    open_stack: list[dict] = []
    autonumber: Any = False
    pending_id: dict | None = None

    def current() -> list[dict]:
        return container_stack[-1]

    def flush_pending() -> None:
        nonlocal pending_id
        pending_id = None  # ligne brute : sans effet sur le modèle

    def take_id(kind: str, line_no: int, raw: str) -> str:
        nonlocal pending_id
        seed = f"{line_no}:{raw.strip()}"
        if pending_id is None:
            return _generate_id(kind, seen_ids, seed)
        pending = pending_id
        pending_id = None
        if pending["id"] in seen_ids:
            # doublon : régénéré, comme côté TypeScript
            return _generate_id(
                kind, seen_ids, f"dup:{pending['id']}:{seed}")
        seen_ids.add(pending["id"])
        return pending["id"]

    for i in range(header_index + 1, len(lines)):
        raw = lines[i]
        line_no = i + 1

        match = _ID_COMMENT_RE.match(raw)
        if match is not None:
            flush_pending()
            pending_id = {"id": match.group(2), "line": line_no}
            continue

        if _COMMENT_RE.match(raw) or raw.strip() == "":
            flush_pending()
            continue

        if _END_RE.match(raw):
            flush_pending()
            if not open_stack:
                raise UrbanSequenceError(
                    "PARSE_ERROR",
                    f"« end » sans bloc ouvert (ligne {line_no})",
                    line_no)
            top = open_stack.pop()
            if top["type"] == "block":
                container_stack.pop()
            continue

        match = _BRANCH_RE.match(raw)
        if match is not None:
            flush_pending()
            keyword = match.group(2)
            top = open_stack[-1] if open_stack else None
            if (top is None or top["type"] != "block"
                    or top["node"]["type"] != _BRANCH_PARENT[keyword]):
                raise UrbanSequenceError(
                    "PARSE_ERROR",
                    f"« {keyword} » hors d'un bloc "
                    f"« {_BRANCH_PARENT[keyword]} » (ligne {line_no})",
                    line_no)
            branch = {
                "keyword": keyword,
                "label": _decode_entities(match.group(3) or ""),
                "children": [],
            }
            top["node"]["branches"].append(branch)
            container_stack.pop()
            container_stack.append(branch["children"])
            continue

        match = _BLOCK_OPEN_RE.match(raw)
        if match is not None:
            node_id = take_id("block", line_no, raw)
            branch = {
                "keyword": match.group(2),
                "label": _decode_entities(match.group(3) or ""),
                "children": [],
            }
            node = {
                "kind": "block",
                "id": node_id,
                "type": match.group(2),
                "branches": [branch],
            }
            current().append(node)
            open_stack.append({"type": "block", "node": node,
                               "line": line_no})
            container_stack.append(branch["children"])
            continue

        if _BOX_RE.match(raw):
            flush_pending()
            open_stack.append({"type": "box", "line": line_no})
            continue

        match = _AUTONUMBER_RE.match(raw)
        if match is not None:
            flush_pending()
            if match.group(2) is None:
                autonumber = True
            else:
                autonumber = {
                    "start": int(match.group(2)),
                    "step": 1 if match.group(3) is None
                    else int(match.group(3)),
                }
            continue

        participant = _match_participant(raw)
        if participant is not None:
            flush_pending()
            current().append({
                "kind": "participant",
                "alias": participant.alias,
                "label": (_decode_entities(participant.label)
                          if participant.label is not None
                          else participant.alias),
                "type": "actor" if participant.keyword == "actor"
                else "participant",
            })
            continue

        note = _match_note(raw)
        if note is not None:
            position_raw = note.position.lower()
            if position_raw == "over":
                position = "over"
            elif position_raw.startswith("left"):
                position = "left"
            else:
                position = "right"
            current().append({
                "kind": "note",
                "id": take_id("note", line_no, raw),
                "position": position,
                "participants": [part.strip()
                                 for part in note.participants.split(",")],
                "text": _decode_entities(note.text),
            })
            continue

        message = _match_message(raw)
        if (message is not None
                and not re.search(r"[<>]", message.source)
                and not re.search(r"[<>]", message.target)):
            current().append({
                "kind": "message",
                "id": take_id("message", line_no, raw),
                "from": message.source,
                "to": message.target,
                "arrow": _ARROW_KIND[message.arrow],
                "label": _decode_entities(message.label),
            })
            continue

        # construction non prévue : sans effet sur le modèle
        flush_pending()

    flush_pending()
    if open_stack:
        unclosed = open_stack[-1]
        raise UrbanSequenceError(
            "PARSE_ERROR",
            f"bloc ouvert ligne {unclosed['line']} jamais fermé "
            "(« end » manquant)",
            unclosed["line"])

    # --- modèle : même ordre de visite que SequenceDocument.getModel
    extend_items = _normalize_extend(extend)

    def extend_of(item_id: str) -> dict:
        return extend_items.get(item_id, {})

    participants: list[dict] = []
    declared: set[str] = set()

    def add_participant(alias: str, ptype: str, label: str) -> None:
        if alias not in declared:
            declared.add(alias)
            participants.append({
                "kind": "participant",
                "id": alias,
                "type": ptype,
                "label": label,
                "extend": extend_of(alias),
            })

    def walk(nodes: list[dict], visit) -> None:
        for node in nodes:
            visit(node)
            if node["kind"] == "block":
                for branch in node["branches"]:
                    walk(branch["children"], visit)

    def visit_declared(node: dict) -> None:
        if node["kind"] == "participant":
            add_participant(node["alias"], node["type"], node["label"])

    def visit_implicit(node: dict) -> None:
        if node["kind"] == "message":
            add_participant(node["from"], "participant", node["from"])
            add_participant(node["to"], "participant", node["to"])
        elif node["kind"] == "note":
            for participant in node["participants"]:
                add_participant(participant, "participant", participant)

    walk(root, visit_declared)
    walk(root, visit_implicit)

    items: list[dict] = []
    counter = (autonumber["start"]
               if isinstance(autonumber, dict) else 1)
    step = (autonumber["step"]
            if isinstance(autonumber, dict) else 1)

    def visit_items(node: dict) -> None:
        nonlocal counter
        if node["kind"] == "message":
            number = None if autonumber is False else counter
            if autonumber is not False:
                counter += step
            items.append({
                "kind": "message",
                "id": node["id"],
                "from": node["from"],
                "to": node["to"],
                "arrow": node["arrow"],
                "label": node["label"],
                "number": number,
                "extend": extend_of(node["id"]),
            })
        elif node["kind"] == "note":
            items.append({
                "kind": "note",
                "id": node["id"],
                "position": node["position"],
                "participants": list(node["participants"]),
                "text": node["text"],
                "extend": extend_of(node["id"]),
            })
        elif node["kind"] == "block":
            items.append({
                "kind": "block",
                "id": node["id"],
                "type": node["type"],
                "branches": [
                    {
                        "label": branch["label"],
                        "children": [
                            child["id"] for child in branch["children"]
                            if child["kind"] in
                            ("message", "note", "block")
                        ],
                    }
                    for branch in node["branches"]
                ],
                "extend": extend_of(node["id"]),
            })

    walk(root, visit_items)

    return {
        "autonumber": autonumber,
        "participants": participants,
        "items": items,
        "extend": _diagram_extend(extend),
    }
