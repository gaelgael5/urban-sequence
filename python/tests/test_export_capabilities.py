"""Capacités d'export (standard urban-*) : le paquet publie
``static/export-capabilities.json``, identique à ce que rend
``getExportCapabilities()`` (vérifié côté navigateur par
scripts/smoke-package.mjs) — un serveur annonce les formats sans
navigateur."""

import json

from starlette.applications import Starlette
from starlette.testclient import TestClient

import urban_sequence


def _capabilities() -> dict:
    path = urban_sequence.STATIC_DIR / "export-capabilities.json"
    return json.loads(path.read_text(encoding="utf-8"))


def test_capabilities_file_is_published():
    capabilities = _capabilities()

    assert capabilities["standard"] == "1"
    assert capabilities["component"] == {
        "name": "urban-sequence",
        "version": urban_sequence.__version__,
    }
    assert [ fmt["id"] for fmt in capabilities["formats"] ] == [
        "svg", "png", "mermaid", "plantuml" ]


def test_capabilities_file_is_served_by_mount():
    app = Starlette()
    urban_sequence.mount(app, "/api/sequence")
    client = TestClient(app)

    response = client.get("/api/sequence/export-capabilities.json")
    assert response.status_code == 200
    assert response.json() == _capabilities()
