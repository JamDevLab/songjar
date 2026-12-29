// Songs go in both directions, and a broken one does not hold up the others.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { startApp } from "./app.mjs";

test("a broken song is skipped, and songs missing on the server are marked and uploaded", async (t) => {
  const { browser, folder, open, click, until, stopServer } = await startApp(t, "test-transfer", 8436);
  const music = path.join(folder, "music");
  // A failed run must not leave a folder the next one cannot delete.
  t.after(() => fs.chmodSync(music, 0o755));
  const text = (id) => `document.getElementById('${id}').textContent`;
  const songs = "[...document.querySelectorAll('#device-songs .title')].map((title) => title.textContent).sort().join()";
  const marked = "[...document.querySelectorAll('#device-songs .local')].map((mark) => mark.closest('li').querySelector('.title').textContent).sort().join()";
  const refresh = () => browser.eval("document.dispatchEvent(new Event('visibilitychange'))");
  const original = fs.readFileSync(path.join(music, "Test - One.m4a"));

  // First in the list, listed but not readable.
  fs.writeFileSync(path.join(music, "Test - Broken.mp3"), "x", { mode: 0o000 });
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 3");
  await click("#sync");
  await until(`${songs} === 'One,Two' && ${text("status")}.includes('1 Song konnte nicht gespeichert werden')`);
  await until(`${text("upload-text")} === 'Alle Songs sind auch auf dem Server.' && document.getElementById('upload-all').hidden`);
  assert.equal(await browser.eval(marked), "");

  // Deleted on the server: marked here, but kept, and nothing is uploaded by itself.
  for (const name of ["Test - One.m4a", "Test - Two.mp3"]) fs.rmSync(path.join(music, name));
  await refresh();
  await until(`${marked} === 'One,Two' && ${text("upload-text")} === '2 Songs nur auf diesem Gerät'`);
  await browser.sleep(500);
  assert.equal(await browser.eval(songs), "One,Two");
  assert.deepEqual(fs.readdirSync(music).filter((name) => !name.startsWith(".")), ["Test - Broken.mp3"]);

  // The server cannot save: the app says so and the songs stay marked.
  fs.chmodSync(music, 0o555);
  await click("#upload-all");
  await until(`${text("status")}.includes('Prüfe den freien Platz')`);
  fs.chmodSync(music, 0o755);
  assert.equal(await browser.eval(marked), "One,Two");

  await click("#upload-all");
  await until(`${text("status")} === '2 Songs auf den Server geladen.' && ${marked} === ''`);
  assert.deepEqual(fs.readFileSync(path.join(music, "Test - One.m4a")), original);
  assert.equal(fs.readdirSync(music).some((name) => name.startsWith(".upload")), false);

  // A slow tap lifts the song for a moment, but still plays it. The list works as before afterwards.
  await browser.cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
  const [x, y] = await browser.eval("(() => { document.querySelector('[data-tab=songs]').click(); const box = document.querySelector('#device-songs .play').getBoundingClientRect(); return [box.x + 80, box.y + box.height / 2]; })()");
  await browser.cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await browser.sleep(350);
  assert.equal(await browser.eval("document.querySelectorAll('.lifted').length"), 1);
  await browser.cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await until("!document.getElementById('mini').hidden && !document.querySelector('.lifted, .sorting')");

  // Without the server nobody knows what is missing there.
  await stopServer();
  await refresh();
  await until("!document.getElementById('refresh').hidden");
  assert.equal(await browser.eval(`${marked} + document.getElementById('upload').hidden`), "true");
});
