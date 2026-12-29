# Installation

[English](INSTALLATION.md) · **Deutsch**

Mit dem [Schnellstart](../README.de.md#schnellstart) läuft der Server. Hier geht es um Passwort, HTTPS, das Installieren der App und Updates. Starte nach jeder Änderung an `.env` den Server mit `docker compose up -d` neu.

## Passwort setzen

Ohne Passwort kann jeder, der den Server erreicht, Songs laden und endgültig löschen. Trage deshalb eins in `.env` ein:

```ini
APP_PASSWORD='ein langes Passwort'
```

Die einfachen Anführungszeichen sorgen dafür, dass Zeichen wie `$` und `#` erhalten bleiben. Die App fragt einmal nach dem Passwort. Die Anmeldung gilt 400 Tage und verlängert sich jedes Mal, wenn du die App öffnest und sie den Server erreicht. Änderst du das Passwort, müssen sich alle Geräte neu anmelden. Gespeicherte Songs laufen auch ohne Anmeldung. Verwende im Netz HTTPS, sonst geht das Passwort unverschlüsselt über die Leitung.

## HTTPS einrichten

Browser installieren die App und starten sie ohne Netz nur, wenn sie über HTTPS geladen wurde. Diese Schritte nutzen Nginx Proxy Manager auf einem NAS. Gib den Server nicht im Internet frei, auch nicht mit Passwort.

Du brauchst eine Domain oder Subdomain, die in deinem Heimnetz auf den Nginx Proxy Manager zeigt.

1. Lege auf dem NAS wie im Schnellstart einen Ordner mit `docker-compose.yml`, `.env` und einem leeren Ordner `music/` an. Erstelle `music/` selbst, sonst legt Docker ihn mit den Rechten von root an und der Server kann keine Songs speichern. Prüfe auch `PUID` und `PGID`.
2. Starte den Server mit `docker compose up -d`.

   Kann das NAS das Image nicht herunterladen, hole dir bei den [Releases](https://github.com/JamDevLab/songjar/releases) die Datei für seinen Prozessor, zum Beispiel `songjar-1.0.0-image-amd64.tar`. Importiere sie im NAS oder mit `docker load -i` und dem Namen der Datei.
3. Lege im Nginx Proxy Manager einen Proxy Host an:
   - Domain: zum Beispiel `musik.example.com`
   - Scheme: `http`
   - Forward Hostname / IP: die LAN-Adresse des NAS, zum Beispiel `192.168.1.10`
   - Forward Port: `8420`
   - Cache Assets: aus
4. Wähle unter SSL ein gültiges Let's-Encrypt-Zertifikat und schalte Force SSL ein. Mit der DNS-Challenge muss dafür kein Port im Router offen sein. Ein selbst signiertes Zertifikat reicht für die Offline-Funktion meist nicht.
5. Ist der Proxy aus dem Internet erreichbar, erlaube in einer Access List nur dein Heimnetz. Nimm dort keine Anmeldung mit Benutzername und Passwort, sie kann die Installation der App stören.

## App installieren

Öffne die HTTPS-Adresse auf dem Gerät:

- iPhone und iPad: Tippe in Safari auf Teilen und dann auf „Zum Home-Bildschirm“. Speichere die Songs erst in der installierten App, denn sie hat einen eigenen Speicher.
- Android: Öffne in Chrome das Menü und tippe auf „Zum Startbildschirm hinzufügen“.
- Computer: Klicke in Chrome oder Edge auf das Installationssymbol in der Adressleiste.

Ohne Installation läuft die App auch im Browser.

Löschst du die App auf iPhone oder iPad, sind auch die gespeicherten Songs weg. Auf anderen Geräten passiert das, wenn du die Browserdaten löschst. Behalte die Originale auf dem Server und sichere dort den Ordner `music/`.

## Wiedergabe testen

1. Speichere zwei Songs in der installierten App. Lass die App dabei offen.
2. Beende die App, schalte den Flugmodus ein und starte sie neu.
3. Spiele den ersten Song ab, sperre den Bildschirm und warte, bis der zweite läuft. Wiederholt die App alle Songs, beginnt die Liste nach dem letzten von vorn.
4. Probiere auf dem Sperrbildschirm Pause, Weiter und Zurück aus.
5. Tippe unter „Einstellungen“ auf „SongJar“ mit der Versionsnummer. Dort steht mit Uhrzeit, welcher Song im Hintergrund gestartet ist und ob ein Start fehlgeschlagen ist.

## Testversion neben der normalen

Beide Versionen laufen auf demselben Server, jede in einem eigenen Ordner. Docker Compose trennt Container und Daten nach dem Ordnernamen.

1. Lege neben dem normalen Ordner einen zweiten an, zum Beispiel `songjar-test`, mit `docker-compose.yml` und einem eigenen Ordner `music/`.
2. Kopiere die `.env` und ergänze:

   ```ini
   IMAGE_TAG=test
   BIND_PORT=8421
   ```

3. Starte die Testversion in ihrem Ordner mit `docker compose up -d`. Baue sie vorher mit `docker build -t ghcr.io/jamdevlab/songjar:test .` aus dem Quellcode.
4. Lege im Nginx Proxy Manager einen zweiten Proxy Host mit eigener Subdomain und Port `8421` an. Durch die eigene Adresse hat die Test-App auch auf dem Gerät ihre eigenen Songs. Gib ihr beim Hinzufügen zum Home-Bildschirm einen anderen Namen, etwa „Musik Test“.

Ist die Testversion gut, übernimm genau dieses Image im normalen Ordner:

```bash
docker tag ghcr.io/jamdevlab/songjar:test ghcr.io/jamdevlab/songjar:latest && docker compose up -d
```

## Updates

Führe `docker compose pull && docker compose up -d` aus.

Nach einem Update des Containers lädt die App die neue Oberfläche beim nächsten Öffnen. Läuft gerade ein Song, erscheint stattdessen der Knopf „Neue Version laden“. Gespeicherte Songs bleiben erhalten.
