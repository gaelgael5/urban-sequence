"""urban_sequence.parse : lecture seule du Mermaid côté Python —
fixtures partagées avec le parseur TypeScript, identifiants
déterministes, erreurs typées du contrat."""

from pathlib import Path

import pytest

from urban_sequence import UrbanSequenceError, parse

FIXTURES = (Path(__file__).resolve().parents[2]
            / "test" / "fixtures" / "roundtrip")


def fixture_paths():
    paths = sorted(FIXTURES.glob("*.mmd"))
    assert len(paths) >= 15, "fixtures partagées introuvables"
    return paths


@pytest.mark.parametrize(
    "path", fixture_paths(), ids=lambda path: path.name)
def test_every_shared_fixture_parses(path):
    model = parse(path.read_text(encoding="utf-8"))
    assert isinstance(model["participants"], list)
    assert isinstance(model["items"], list)
    for item in model["items"]:
        assert item["id"], item
        assert "extend" in item


def test_generated_ids_are_deterministic():
    text = ("sequenceDiagram\n"
            "  A->>B: un\n"
            "  B-->>A: deux\n"
            "  Note over A: annotation\n"
            "  alt choix\n"
            "    A->>B: trois\n"
            "  end\n")
    first = [item["id"] for item in parse(text)["items"]]
    second = [item["id"] for item in parse(text)["items"]]
    assert first == second
    assert len(set(first)) == len(first)


def test_model_shape_matches_contract():
    model = parse((FIXTURES / "01-exemple-contrat.mmd")
                  .read_text(encoding="utf-8"))
    assert model["autonumber"] is True
    assert [p["id"] for p in model["participants"]] == ["C", "A"]
    message = model["items"][0]
    assert message == {
        "kind": "message",
        "id": "m-7f3a",
        "from": "C",
        "to": "A",
        "arrow": "solid-arrow",
        "label": "Créer la commande",
        "number": 1,
        "extend": {},
    }
    block = next(i for i in model["items"] if i["kind"] == "block")
    assert block["type"] == "alt"
    assert [b["label"] for b in block["branches"]] \
        == ["stock disponible", "rupture"]


def test_extend_entries_are_exposed_and_wrapped():
    text = "sequenceDiagram\n  %% @m-aaaa\n  A->>B: x\n"
    extend = {"version": 1, "items": {
        "m-aaaa": {"description": "détail"},
        "A": "pas un objet",
    }}
    model = parse(text, extend)
    assert model["items"][0]["extend"] == {"description": "détail"}
    participant = model["participants"][0]
    assert participant["extend"] == {"value": "pas un objet"}


def test_diagram_entry_is_exposed():
    text = "sequenceDiagram\n  A->>B: x\n"
    references = [{"cle": "DOM-1", "type": "domaine", "nom": "Commande"}]
    model = parse(text, {"version": 1, "items": {},
                         "diagram": {"references": references}})
    assert model["extend"] == {"references": references}
    assert parse(text)["extend"] == {}
    assert parse(text, {"version": 1, "diagram": "x"})["extend"] \
        == {"value": "x"}


def test_duplicate_id_is_regenerated():
    text = ("sequenceDiagram\n"
            "  %% @m-dupe\n"
            "  A->>B: premier\n"
            "  %% @m-dupe\n"
            "  B-->>A: second\n")
    ids = [item["id"] for item in parse(text)["items"]]
    assert ids[0] == "m-dupe"
    assert ids[1] != "m-dupe"
    assert len(set(ids)) == 2


def test_unclosed_block_raises_parse_error_with_line():
    with pytest.raises(UrbanSequenceError) as exc:
        parse("sequenceDiagram\n  alt choix\n    A->>B: x\n")
    assert exc.value.code == "PARSE_ERROR"
    assert exc.value.line == 2


def test_orphan_end_raises_parse_error():
    with pytest.raises(UrbanSequenceError) as exc:
        parse("sequenceDiagram\n  A->>B: x\n  end\n")
    assert exc.value.code == "PARSE_ERROR"
    assert exc.value.line == 3


def test_empty_and_flowchart_raise_not_sequence():
    for text in ("", "   \n", "flowchart TD\n  A --> B\n"):
        with pytest.raises(UrbanSequenceError) as exc:
            parse(text)
        assert exc.value.code == "NOT_SEQUENCE"
