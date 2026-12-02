"""Parité TypeScript / Python : sur chaque fixture partagée, le
modèle rendu par ``urban_sequence.parse`` est identique (JSON) à
celui de ``getModel()`` côté TypeScript.

Les modèles TypeScript sont produits par
``node --experimental-strip-types scripts/dump-ts-models.mjs <dir>``
(fait par la CI) ; ce test lit le dossier via la variable
``URBAN_SEQUENCE_TS_MODELS`` et est sauté si elle est absente.
"""

import json
import os
from pathlib import Path

import pytest

from urban_sequence import parse

FIXTURES = (Path(__file__).resolve().parents[2]
            / "test" / "fixtures" / "roundtrip")

MODELS_DIR = os.environ.get("URBAN_SEQUENCE_TS_MODELS")

pytestmark = pytest.mark.skipif(
    MODELS_DIR is None,
    reason="URBAN_SEQUENCE_TS_MODELS absent (dump TS non généré)")


def model_paths():
    if MODELS_DIR is None:
        return []
    paths = sorted(Path(MODELS_DIR).glob("*.json"))
    return paths


@pytest.mark.parametrize(
    "model_path", model_paths(), ids=lambda path: path.stem)
def test_python_model_equals_typescript_model(model_path):
    expected = json.loads(model_path.read_text(encoding="utf-8"))
    mermaid = (FIXTURES / (model_path.stem + ".mmd")) \
        .read_text(encoding="utf-8")
    model = json.loads(json.dumps(parse(mermaid)))
    assert model == expected


def test_the_dump_covers_every_fixture():
    if MODELS_DIR is None:
        pytest.skip("URBAN_SEQUENCE_TS_MODELS absent")
    dumped = {path.stem for path in Path(MODELS_DIR).glob("*.json")}
    fixtures = {path.stem for path in FIXTURES.glob("*.mmd")}
    assert dumped == fixtures
