# Image de l'application de démonstration urban-sequence.
# Trois étages : build du front (npm), construction de la roue
# Python, image d'exécution qui INSTALLE la roue (le composant est
# servi par urban_sequence.mount, jamais copié dans l'application).

FROM node:22-bookworm AS front
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json vite.config.js ./
COPY src ./src
COPY scripts ./scripts
COPY python ./python
RUN node scripts/build-python-package.mjs

FROM python:3.12-slim AS wheel
WORKDIR /build
COPY --from=front /build/python ./python
RUN pip install --no-cache-dir build \
 && python -m build --wheel python/

FROM python:3.12-slim
WORKDIR /app
COPY --from=wheel /build/python/dist/*.whl /tmp/wheels/
# opentelemetry-api 1.46 change la signature de get_logger, que
# FastAPI (0.165) appelle encore à l'ancienne : toute requête échoue.
# À retirer quand FastAPI suivra.
RUN pip install --no-cache-dir /tmp/wheels/*.whl fastapi uvicorn \
    "opentelemetry-api<1.46" \
 && rm -rf /tmp/wheels
COPY demo/app.py demo/index.html ./demo/
COPY site ./site
EXPOSE 8000
CMD ["uvicorn", "demo.app:app", "--host", "0.0.0.0", "--port", "8000"]
