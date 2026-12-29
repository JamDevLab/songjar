# Installation

**English** · [Deutsch](INSTALLATION.de.md)

The [quick start](../README.md#quick-start) gets the server running. This page covers the password, HTTPS, installing the app and updates. Run `docker compose up -d` after every change to `.env`.

## Set a password

Without a password, everyone who reaches the server can load songs and delete them for good. Enter one in `.env`:

```ini
APP_PASSWORD='a long password'
```

The single quotes keep characters such as `$` and `#` intact. The app asks for the password once. The login lasts 400 days and starts over each time you open the app and it reaches the server. If you change the password, every device has to log in again. Saved songs play without logging in. Use HTTPS on your network, otherwise the password travels unencrypted.

## Set up HTTPS

Browsers install the app and start it offline only if it was loaded over HTTPS. These steps use Nginx Proxy Manager on a NAS. Do not open the server to the internet, not even with a password.

You need a domain or subdomain that points to Nginx Proxy Manager inside your home network.

1. Create a folder with `docker-compose.yml`, `.env` and an empty folder `music/` on the NAS, as in the quick start. Create `music/` yourself. Otherwise Docker creates it as root and the server cannot save songs. Check `PUID` and `PGID` as well.
2. Start the server with `docker compose up -d`.

   If the NAS cannot download the image, get the file for its processor from the [releases](https://github.com/JamDevLab/songjar/releases), for example `songjar-1.0.0-image-amd64.tar`. Import it in the NAS or with `docker load -i` and the name of the file.
3. Add a proxy host in Nginx Proxy Manager:
   - Domain: for example `music.example.com`
   - Scheme: `http`
   - Forward Hostname / IP: the LAN address of the NAS, for example `192.168.1.10`
   - Forward Port: `8420`
   - Cache Assets: off
4. Choose a valid Let's Encrypt certificate under SSL and turn on Force SSL. With the DNS challenge you do not have to open a port on your router. A self-signed certificate is usually not enough for offline use.
5. If the proxy can be reached from the internet, allow only your home network in an access list. Do not use a login with user name and password there, because it can break the installation of the app.

## Install the app

Open the HTTPS address on the device:

- iPhone and iPad: in Safari, tap Share and then "Add to Home Screen". Save songs only after that, in the installed app, because it has its own storage.
- Android: in Chrome, open the menu and tap "Add to Home screen".
- Computer: in Chrome or Edge, click the install icon in the address bar.

The app also works in the browser without installing it.

On iPhone and iPad, deleting the app deletes the saved songs as well. Elsewhere, clearing the browser data does. Keep the originals on the server and back up the folder `music/`.

## Test playback

1. Save two songs in the installed app. Keep it open while you do.
2. Close the app, turn on airplane mode and start it again.
3. Play the first song, lock the screen and wait until the second one plays. If the app repeats all songs, the list starts over after the last one.
4. Try pause, next and previous on the lock screen.
5. Under "Settings", tap "SongJar" with the version number. The log shows the time at which each song started in the background, and whether a start failed.

## Run a test version next to the normal one

Both versions run on the same server, each in its own folder. Docker Compose separates containers and data by the folder name.

1. Create a second folder next to the normal one, for example `songjar-test`, with `docker-compose.yml` and its own `music/` folder.
2. Copy `.env` and add:

   ```ini
   IMAGE_TAG=test
   BIND_PORT=8421
   ```

3. Start the test version in its folder with `docker compose up -d`. Before that, build it from the source code with `docker build -t ghcr.io/jamdevlab/songjar:test .`.
4. Add a second proxy host with its own subdomain and port `8421`. With its own address, the test app also has its own songs on the device. Give it another name when you add it to the home screen, for example "Music test".

When the test version is good, use exactly that image in the normal folder:

```bash
docker tag ghcr.io/jamdevlab/songjar:test ghcr.io/jamdevlab/songjar:latest && docker compose up -d
```

## Updates

Run `docker compose pull && docker compose up -d`.

After an update of the container, the app loads its new version the next time you open it. If a song is playing, the button "Load new version" appears instead. Saved songs are kept.
