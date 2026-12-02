"""Application FastAPI de démonstration d'urban-sequence.

Le chemin d'intégration réel d'un hôte : la roue Python est
installée, et c'est ``urban_sequence.mount(app, "/api/sequence")``
qui sert le JS, le CSS et les types du composant — rien n'est copié
dans l'application. Le reste (coquille HTML, logique de la page,
fichiers d'exemple) est le contenu de démonstration partagé avec la
page statique GitHub Pages, servi depuis ``site/``.
"""

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from starlette.staticfiles import StaticFiles

import urban_sequence

ROOT = Path(__file__).parent
SITE = ROOT.parent / "site"

app = FastAPI(title="urban-sequence — démonstration")

urban_sequence.mount(app, "/api/sequence")
app.mount("/static", StaticFiles(directory=SITE), name="demo-static")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "urban_sequence": urban_sequence.__version__}


@app.get("/")
def index() -> FileResponse:
    return FileResponse(ROOT / "index.html")
