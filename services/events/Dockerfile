FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    SERVICE_PORT=8002

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY packages/tip-common /packages/tip-common
RUN pip install --upgrade pip && pip install /packages/tip-common

COPY services/events/requirements.txt ./requirements.txt
RUN pip install -r requirements.txt

COPY services/events/app ./app

# Exécution sans privilèges (le conteneur ne tourne plus en root).
RUN useradd --system --uid 10001 --home-dir /tmp/tip --shell /usr/sbin/nologin tip \
    && mkdir -p /app/storage /tmp/tip \
    && chown -R tip:tip /app /tmp/tip
ENV HOME=/tmp/tip
USER tip

EXPOSE 8002

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8002/health')" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8002"]
