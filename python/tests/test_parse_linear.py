"""Lecture en temps linéaire des lignes de participant, de note, de
message, de bloc et de branche.

Les anciennes expressions restent ici comme référence : les nouvelles
fonctions doivent rendre les mêmes groupes sur toutes les lignes
courtes d'un petit alphabet piégeux, puis sur des lignes tirées au
hasard. Les lignes piégées, qui bloquaient la lecture plusieurs
minutes, se lisent maintenant en une fraction de seconde.
"""

import importlib
import itertools
import random
import re
import time

import pytest

from urban_sequence import parse

# le paquet exporte la fonction parse sous le nom du module
parse_module = importlib.import_module("urban_sequence.parse")

# référence : les expressions de la version 2.2.1
OLD_PARTICIPANT = re.compile(
    r"^(\s*)(participant|actor)\s+(.+?)(@\{[^}]*\})?(?:\s+as\s+(.+?))?\s*$")
OLD_NOTE = re.compile(
    r"^((\s*)note\s+(left of|right of|over)\s+(.+?))\s*:\s?([^\r]*)\r?$",
    re.IGNORECASE)
OLD_BLOCK_OPEN = re.compile(
    r"^(\s*)(alt|opt|loop|par|critical|break|rect)(?:\s+(.*?))?\s*$")
OLD_BRANCH = re.compile(r"^(\s*)(else|and|option)(?:\s+(.*?))?\s*$")
OLD_MESSAGE = re.compile(
    r"^((\s*)(.+?)\s*(-->>|->>|-->|->|--x|-x|--\)|-\))\s*([+-]?)\s*(.+?))"
    r"\s*:\s?([^\r]*)\r?$")


def _groups(match):
    return None if match is None else match.groups()


def _same_as_before(kind, line):
    if kind == "participant":
        old = _groups(OLD_PARTICIPANT.match(line))
        new = parse_module._match_participant(line)
    elif kind == "note":
        old = _groups(OLD_NOTE.match(line))
        new = parse_module._match_note(line)
    elif kind == "message":
        old = _groups(OLD_MESSAGE.match(line))
        new = parse_module._match_message(line)
    elif kind == "block":
        old = _groups(OLD_BLOCK_OPEN.match(line))
        new = _groups(parse_module._BLOCK_OPEN_RE.match(line))
    else:
        old = _groups(OLD_BRANCH.match(line))
        new = _groups(parse_module._BRANCH_RE.match(line))
    assert (None if new is None else tuple(new)) == old, repr(line)


# (genre, débuts de ligne, alphabet, longueur maximale de la suite)
EXHAUSTIVE = [
    ("message", ["", " ", "a"], " \ra->:+x", 5),
    ("message", ["a-", " -", "a->"], " \r>:-+a", 5),
    ("note", ["note over", "note over ", "Note left of  "], " \ra:,", 6),
    ("participant", ["participant", "actor  "], " as@{}\r", 6),
    ("participant", ["participant A", "participant A as"], " as@{}", 6),
    ("block", ["alt", " opt"], " \rax\u2028", 5),
    ("branch", ["else", " and"], " \rax\u2028", 5),
]


@pytest.mark.parametrize(
    ("kind", "heads", "alphabet", "depth"), EXHAUSTIVE,
    ids=[f"{case[0]}-{index}" for index, case in enumerate(EXHAUSTIVE)])
def test_toutes_les_lignes_courtes_se_lisent_comme_avant(
        kind, heads, alphabet, depth):
    for head in heads:
        for size in range(depth + 1):
            for tail in itertools.product(alphabet, repeat=size):
                _same_as_before(kind, head + "".join(tail))


COMMON = [" ", " ", "  ", "\t", "\r", "\u2028", "\u00a0", "a", "B", "é",
          ":", ": ", ",", "x"]
RANDOM = {
    "participant": (["participant", "actor", " participant"],
                    COMMON + ["as", " as ", "@", "{", "}", "@{", "@{ }"]),
    "note": (["note over", "Note left of", " note right of", "note"],
             COMMON + ["over", "left of", "right of", "A,B", "#59;"]),
    "message": (["", " ", "A"],
                COMMON + ["-", ">", ">>", "->", "->>", "-->", "-->>", "--x",
                          "-x", "--)", "-)", ")", "+", "<", "<<"]),
    "block": (["alt", " opt", "loop"], COMMON + ["alt", "end"]),
    "branch": (["else", " and", "option"], COMMON + ["else", "end"]),
}


@pytest.mark.parametrize("kind", sorted(RANDOM))
def test_des_lignes_tirees_au_hasard_se_lisent_comme_avant(kind):
    heads, tokens = RANDOM[kind]
    rnd = random.Random(f"urban-sequence:{kind}")
    for _ in range(20_000):
        parts = [rnd.choice(heads)] if rnd.random() < 0.8 else []
        parts += [rnd.choice(tokens) for _ in range(rnd.randint(0, 10))]
        _same_as_before(kind, "".join(parts))


SIZE = 200_000
TRAPS = [
    "  A -> " + " " * SIZE + "B",
    "  A" + " " * SIZE + "->B",
    "  A->>B" + " " * SIZE + "x",
    "  A" + "-" * SIZE + ": x",
    "  A->>B: x" + "\r:" * (SIZE // 2) + "y",
    "  note over " + " " * SIZE + "A",
    "  note over A" + " " * SIZE + "B",
    "  participant A" + " " * SIZE + "B",
    "  participant A" + "@{" * (SIZE // 2),
    "  participant A" + " @{} B" * (SIZE // 6),
    "  participant A as" + " " * SIZE + "x",
    "  alt " + " " * SIZE + "x" + " " * SIZE + "y",
]


@pytest.mark.parametrize("line", TRAPS, ids=lambda line: repr(line[:16]))
def test_une_ligne_piegee_se_lit_en_moins_d_une_seconde(line):
    text = "sequenceDiagram\n" + line + ("\n  end" if "alt" in line else "")
    started = time.perf_counter()
    parse(text)
    assert time.perf_counter() - started < 1.0
