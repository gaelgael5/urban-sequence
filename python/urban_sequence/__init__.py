"""urban-sequence — sequence diagram editor web component.

The package embeds the built JS and CSS (and the TypeScript types) of
the ``<urban-sequence>`` custom element, and serves them from a
FastAPI / Starlette application::

    import urban_sequence
    urban_sequence.mount(app, "/api/sequence")

The page then loads ``<path>/urban-sequence.js`` (ES module) and
``<path>/urban-sequence.css``, and uses the ``<urban-sequence>``
element.
"""

from pathlib import Path

from .parse import UrbanSequenceError, parse

__all__ = [ "mount", "parse", "UrbanSequenceError", "STATIC_DIR" ]

__version__ = "1.3.0"

STATIC_DIR = Path(__file__).parent / "static"


def mount(app, path: str = "/api/sequence") -> None:
    """Serves the component's built assets at ``path``.

    ``app`` is a FastAPI or Starlette application. The JS module is
    then available at ``{path}/urban-sequence.js``, the stylesheet at
    ``{path}/urban-sequence.css`` and the TypeScript types under
    ``{path}/types/``.
    """

    from starlette.staticfiles import StaticFiles

    app.mount(path, StaticFiles(directory=STATIC_DIR), name="urban-sequence")
