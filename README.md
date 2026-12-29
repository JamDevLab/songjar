<div align="center">

<img src="public/icon.svg" alt="" width="96">

# SongJar

### Your music, saved on your device

**English** · [Deutsch](README.de.md)

[![Release](https://img.shields.io/github/v/release/JamDevLab/songjar)](https://github.com/JamDevLab/songjar/releases)
[![License](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue)](LICENSE)
[![CI](https://github.com/JamDevLab/songjar/actions/workflows/ci.yml/badge.svg)](https://github.com/JamDevLab/songjar/actions/workflows/ci.yml)

</div>

SongJar is a simple self-hosted PWA music player for people who want to keep their songs instead of streaming them. Your server holds the songs. The app runs in the browser on phones, tablets and computers. It saves the songs on the device and plays them there without a connection, even with the screen locked. On the home screen the app is called "Music".

<p align="center">
  <img src="docs/screenshots/en/songs.png" alt="Song list with covers and favorites" width="240">
  <img src="docs/screenshots/en/player.png" alt="Player with progress bar" width="240">
  <img src="docs/screenshots/en/edit.png" alt="Editing: sort songs and select them for deletion" width="240">
</p>

## Features

- Plays saved songs offline, with controls on the lock screen
- Takes your own `.m4a` and `.mp3` files from a folder
- Can save every song from the server on a device automatically
- Uploads MP3 and M4A files from the device to the server
- Deletes songs from the device, the server or both, with undo
- Favorites, shared between devices if you want, search, sorting, shuffle and repeat
- Asks for one password and stays logged in
- English and German, light and dark, keyboard control on a computer

## Privacy

SongJar has no accounts, no ads and no tracking. Your songs, favorites and settings stay on your server and your devices.

## Quick start

You need Docker with Compose.

1. Create a folder and get the two files for it:

   ```bash
   mkdir -p songjar/music && cd songjar
   curl -LO https://raw.githubusercontent.com/JamDevLab/songjar/main/docker-compose.yml
   curl -Lo .env https://raw.githubusercontent.com/JamDevLab/songjar/main/.env.example
   ```

2. Put your `.m4a` and `.mp3` files into `music/`. From the name `Artist - Title.m4a` the app reads artist and title.
3. Set `APP_PASSWORD` in `.env`, because every device in your network can reach the server. The container writes to `music/` as user 1000. If the folder belongs to another user, enter the numbers that `id` prints as `PUID` and `PGID`.
4. Start the server:

   ```bash
   docker compose up -d
   ```

5. Open <http://localhost:8420>.

On other devices, the app needs HTTPS to install and start offline. [Installation](docs/INSTALLATION.md) shows how to set it up with Nginx Proxy Manager. Do not open the server to the internet, not even with a password.

This is the service from [docker-compose.yml](docker-compose.yml):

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

The image `ghcr.io/jamdevlab/songjar` is made for amd64 and arm64, which covers most NAS devices and the Raspberry Pi. Each [release](https://github.com/JamDevLab/songjar/releases) also has it as a file for servers without access to ghcr.io.

The container also runs without the two entries under `volumes`. Docker then keeps the songs and settings in volumes without a name, which are easily lost when you remove the container. Use that only to try it out.

## Configuration

Set these values in `.env`, then run `docker compose up -d`. [.env.example](.env.example) has all of them.

| Variable | Default | Meaning |
|---|---|---|
| `APP_PASSWORD` | empty | Password for the server. Without one, everyone who reaches the server can load songs and delete them for good. Set one even if you use the server on this computer only, because a malicious website could reach it through your browser. |
| `PUID`, `PGID` | `1000` | User and group that own `music/` |
| `BIND_PORT` | `8420` | Port on the host |
| `IMAGE_TAG` | `latest` | Version of the image, for example `1.0.0` |

## Documentation

- [Installation](docs/INSTALLATION.md): password, HTTPS, NAS, install the app, test version, updates
- [Usage](docs/USAGE.md): load, play, sort and delete songs
- [Changelog](CHANGELOG.md)

## Development

The server uses only the Python standard library, and the app is plain JavaScript. The browser tests need Node 22 or later, Chrome and ffmpeg.

```bash
python3 -m unittest discover tests
node --test tests/*.test.mjs
```

`python3 server.py` runs the server without Docker. This builds the image from the source code:

```bash
docker build -t ghcr.io/jamdevlab/songjar:latest .
```

These commands create the pictures in `docs/` from made-up songs:

```bash
node tools/make-screenshots.mjs && node tools/make-social.mjs
```

For a release, set the version in `public/index.html` and in both changelogs, then push a tag such as `v1.0.0`. The workflow runs the tests, publishes the image and creates the GitHub release.

## Contributing

Bug reports, ideas and pull requests are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately as described in [SECURITY.md](SECURITY.md).

## AI assistance

This project was developed with the help of AI tools (Claude by Anthropic). The maintainer set the requirements, made the design decisions and reviewed and tested the results.

## License

Copyright (C) 2026 JamDevLab. [AGPL-3.0-or-later](LICENSE). If you change SongJar and let others use it over a network, you have to offer them your source code.

The icons in the app are [Material Design Icons](https://pictogrammers.com/library/mdi/) (Apache-2.0), see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

SongJar is not affiliated with Apple. iPhone and iPad are trademarks of Apple Inc.
