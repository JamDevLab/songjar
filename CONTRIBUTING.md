# Contributing / Mitwirken

**English** · [Deutsch](#deutsch)

## English

Thanks for helping out! For larger changes, please open an issue first so we can agree on the idea.

### Development

- Requirements and build commands: see [Development](README.md#development).
- Keep it small: please don't add libraries unless there is a strong reason.
- Run `python3 -m unittest discover tests && node --test tests/*.test.mjs` before opening a pull request. Core logic gets a unit test.
- UI strings: write the English text in the code with `t("...")` and add the German one to `public/de.js`. A test finds missing ones.
- If your change affects the look, update the screenshots (see the README, section Development).
- Add changes to `CHANGELOG.md` (English) and `CHANGELOG.de.md` (German).

### License of contributions

Contributions are accepted under the license of the project, [AGPL-3.0-or-later](LICENSE). There is no contributor agreement to sign, and you keep your copyright. Only submit what you wrote yourself or have the right to submit. If you used AI tools, review the result and mention it in the pull request.

## Deutsch

Danke, dass du mithelfen möchtest! Bitte öffne bei größeren Änderungen zuerst ein Issue, damit wir die Idee abstimmen können.

### Entwicklung

- Voraussetzungen und Build-Befehle: siehe [Entwicklung](README.de.md#entwicklung).
- Klein halten: bitte keine Bibliotheken hinzufügen, außer es gibt einen guten Grund.
- Vor dem Pull Request `python3 -m unittest discover tests && node --test tests/*.test.mjs` ausführen. Kernlogik bekommt einen Unit-Test.
- Oberflächentexte: den englischen Text im Code mit `t("...")` schreiben und den deutschen in `public/de.js` eintragen. Ein Test findet fehlende.
- Wenn sich das Aussehen ändert, die Screenshots neu erzeugen (siehe README, Abschnitt Entwicklung).
- Änderungen in `CHANGELOG.md` (Englisch) und `CHANGELOG.de.md` (Deutsch) eintragen.

### Lizenz der Beiträge

Beiträge werden unter der Lizenz des Projekts angenommen, [AGPL-3.0-or-later](LICENSE). Du musst keine Vereinbarung unterschreiben und behältst dein Urheberrecht. Reiche nur ein, was du selbst geschrieben hast oder einreichen darfst. Hast du KI-Werkzeuge genutzt, prüfe das Ergebnis und gib es im Pull Request an.
