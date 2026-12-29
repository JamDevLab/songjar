<div align="center">

<img src="public/icon.svg" alt="" width="96">

# SongJar

### Deine Musik, gespeichert auf deinem Gerät

[English](README.md) · **Deutsch**

[![Release](https://img.shields.io/github/v/release/JamDevLab/songjar)](https://github.com/JamDevLab/songjar/releases)
[![License](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue)](LICENSE)
[![CI](https://github.com/JamDevLab/songjar/actions/workflows/ci.yml/badge.svg)](https://github.com/JamDevLab/songjar/actions/workflows/ci.yml)

</div>

SongJar ist ein einfacher, selbst gehosteter PWA-Musikplayer für alle, die ihre Songs behalten wollen, statt sie zu streamen. Die Songs liegen auf deinem Server. Die App läuft im Browser auf Handy, Tablet und Computer. Sie speichert die Songs auf dem Gerät und spielt sie dort ohne Verbindung ab, auch bei gesperrtem Bildschirm. Auf dem Home-Bildschirm heißt die App „Musik“.

<p align="center">
  <img src="docs/screenshots/de/songs.png" alt="Songliste mit Covern und Favoriten" width="240">
  <img src="docs/screenshots/de/player.png" alt="Player mit Fortschrittsleiste" width="240">
  <img src="docs/screenshots/de/edit.png" alt="Bearbeiten: Songs sortieren und zum Löschen anhaken" width="240">
</p>

## Funktionen

- Spielt gespeicherte Songs ohne Verbindung, mit Steuerung auf dem Sperrbildschirm
- Nimmt eigene `.m4a`- und `.mp3`-Dateien aus einem Ordner
- Speichert auf Wunsch alle Songs vom Server automatisch auf einem Gerät
- Lädt MP3- und M4A-Dateien vom Gerät auf den Server
- Löscht Songs vom Gerät, vom Server oder von beiden, mit „Rückgängig“
- Favoriten, auf Wunsch auf allen Geräten gleich, Suche, Sortieren, zufällige Reihenfolge und Wiederholen
- Fragt einmal nach dem Passwort und bleibt angemeldet
- Deutsch und Englisch, hell und dunkel, am Computer mit Tastatur bedienbar

## Datenschutz

SongJar hat keine Konten, keine Werbung und kein Tracking. Songs, Favoriten und Einstellungen bleiben auf deinem Server und deinen Geräten.

## Schnellstart

Du brauchst Docker mit Compose.

1. Lege einen Ordner an und hole die beiden Dateien dafür:

   ```bash
   mkdir -p songjar/music && cd songjar
   curl -LO https://raw.githubusercontent.com/JamDevLab/songjar/main/docker-compose.yml
   curl -Lo .env https://raw.githubusercontent.com/JamDevLab/songjar/main/.env.example
   ```

2. Lege deine `.m4a`- und `.mp3`-Dateien in `music/` ab. Aus dem Namen `Interpret - Titel.m4a` liest die App Interpret und Titel.
3. Setze `APP_PASSWORD` in `.env`, denn jedes Gerät in deinem Netz kann den Server erreichen. Der Container schreibt als Benutzer 1000 in `music/`. Gehört der Ordner einem anderen Benutzer, trage die Nummern aus der Ausgabe von `id` als `PUID` und `PGID` ein.
4. Starte den Server:

   ```bash
   docker compose up -d
   ```

5. Öffne <http://localhost:8420>.

Auf anderen Geräten braucht die App HTTPS, damit du sie installieren und ohne Netz starten kannst. Unter [Installation](docs/INSTALLATION.de.md) steht, wie du es mit Nginx Proxy Manager einrichtest. Gib den Server nicht im Internet frei, auch nicht mit Passwort.

Das ist der Dienst aus der [docker-compose.yml](docker-compose.yml):

```yaml
services:
  songjar:
    image: "ghcr.io/jamdevlab/songjar:${IMAGE_TAG:-latest}"
    restart: unless-stopped
    environment:
      APP_PASSWORD: "${APP_PASSWORD:-}"
    ports:
      - "${BIND_PORT:-8420}:8420"
    user: "${PUID:-1000}:${PGID:-1000}"
    init: true
    volumes:
      - ./music:/music
      - data:/data
    read_only: true
    tmpfs: [/tmp]
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]

volumes:
  data:
```

Das Image `ghcr.io/jamdevlab/songjar` gibt es für amd64 und arm64, also für die meisten NAS und den Raspberry Pi. Bei jedem [Release](https://github.com/JamDevLab/songjar/releases) liegt es auch als Datei, für Server ohne Zugriff auf ghcr.io.

Der Container läuft auch ohne die beiden Einträge unter `volumes`. Docker legt Songs und Einstellungen dann in Volumes ohne Namen ab, die beim Entfernen des Containers leicht verloren gehen. Nutze das nur zum Ausprobieren.

## Konfiguration

Trage diese Werte in `.env` ein und starte danach `docker compose up -d`. In [.env.example](.env.example) stehen alle.

| Variable | Standard | Bedeutung |
|---|---|---|
| `APP_PASSWORD` | leer | Passwort für den Server. Ohne Passwort kann jeder, der den Server erreicht, Songs laden und endgültig löschen. Setze auch dann eines, wenn du den Server nur an diesem Computer nutzt, denn eine bösartige Website könnte ihn über deinen Browser erreichen. |
| `PUID`, `PGID` | `1000` | Benutzer und Gruppe, denen `music/` gehört |
| `BIND_PORT` | `8420` | Port auf dem Host |
| `IMAGE_TAG` | `latest` | Version des Images, zum Beispiel `1.0.0` |

## Dokumentation

- [Installation](docs/INSTALLATION.de.md): Passwort, HTTPS, NAS, App installieren, Testversion, Updates
- [Bedienung](docs/USAGE.de.md): Songs laden, abspielen, sortieren und löschen
- [Changelog](CHANGELOG.de.md)

## Entwicklung

Der Server nutzt nur die Standardbibliothek von Python, die App ist einfaches JavaScript. Die Browsertests brauchen Node ab Version 22, Chrome und ffmpeg.

```bash
python3 -m unittest discover tests
node --test tests/*.test.mjs
```

`python3 server.py` startet den Server ohne Docker. So baust du das Image aus dem Quellcode:

```bash
docker build -t ghcr.io/jamdevlab/songjar:latest .
```

Diese Befehle erzeugen die Bilder in `docs/` mit erfundenen Songs:

```bash
node tools/make-screenshots.mjs && node tools/make-social.mjs
```

Für ein Release trägst du die Version in `public/index.html` und in beide Changelogs ein und pushst danach einen Tag wie `v1.0.0`. Der Workflow führt die Tests aus, veröffentlicht das Image und legt das GitHub-Release an.

## Mitwirken

Fehlerberichte, Ideen und Pull Requests sind willkommen, siehe [CONTRIBUTING.md](CONTRIBUTING.md#deutsch). Melde Sicherheitslücken privat, wie in [SECURITY.md](SECURITY.md) beschrieben.

## KI-Unterstützung

Dieses Projekt wurde mit Hilfe von KI-Werkzeugen (Claude von Anthropic) entwickelt. Anforderungen, Designentscheidungen sowie Prüfung und Test der Ergebnisse liegen beim Maintainer.

## Lizenz

Copyright (C) 2026 JamDevLab. [AGPL-3.0-or-later](LICENSE). Änderst du SongJar und lässt andere es über ein Netzwerk nutzen, musst du ihnen deinen Quellcode anbieten.

Die Symbole der App stammen aus den [Material Design Icons](https://pictogrammers.com/library/mdi/) (Apache-2.0), siehe [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

SongJar steht in keiner Verbindung zu Apple. iPhone und iPad sind Marken von Apple Inc.
