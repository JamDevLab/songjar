FROM python:3.15-alpine@sha256:13776e2caf0d34b5e76aedb7cec8682d4912b694e2cfda15ec7391124c1d211b

RUN mkdir -m 1777 /data /music

WORKDIR /app
COPY *.py THIRD-PARTY-NOTICES.md LICENSE ./
COPY public/ public/

ENV HOST=0.0.0.0 PORT=8420 MUSIC_DIR=/music DATA_DIR=/data \
    HOME=/tmp PYTHONDONTWRITEBYTECODE=1
EXPOSE 8420
# Keeps both folders writable in a read-only container, even without a mapping.
VOLUME ["/data", "/music"]
USER 1000:1000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s \
    CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8420/', timeout=4)"]

CMD ["python", "server.py"]
