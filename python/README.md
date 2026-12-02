# urban-sequence (Python package)

Serves the built assets of the `<urban-sequence>` web component — a
sequence diagram editor stored as pure Mermaid plus a `.extend.yaml`
annex — from a FastAPI / Starlette application.

```python
from fastapi import FastAPI
import urban_sequence

app = FastAPI()
urban_sequence.mount(app, "/api/sequence")
```

The page then loads `/api/sequence/urban-sequence.js` (ES module) and
`/api/sequence/urban-sequence.css`, and uses the `<urban-sequence>`
element. TypeScript types for the host are served under
`/api/sequence/types/`.

See the [repository](https://github.com/gaelgael5/urban-sequence) for
the component itself.
