// Title and artist can be changed. The file keeps its name, because it is the ID of the song.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { startApp } from "./app.mjs";

test("changed names show everywhere, also in the player, and arrive on other devices", async (t) => {
  const { browser, folder, open, click, until } = await startApp(t, "test-rename", 8447);
  const titles = "[...document.querySelectorAll('#device-songs .title')].map((title) => title.textContent).join()";
  const player = "document.querySelector('#mini .now-title').textContent + '/' + document.querySelector('#mini .now-artist').textContent + '/' + navigator.mediaSession.metadata.title";
  const fillIn = (title, artist) => browser.eval(`document.getElementById("rename-title").value = ${JSON.stringify(title)}; document.getElementById("rename-artist").value = ${JSON.stringify(artist)}`);
  const pencil = "#edit-songs [data-id='Test - One.m4a'] .rename";
  const isOpen = "document.getElementById('rename').open";
  await browser.cdp("Network.enable");
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 2");
  await click("#save-all");
  await until(`${titles} === 'One,Two'`);
  await click("#device-songs .play");
  await until(`${player} === 'One/Test/One' && document.getElementById('audio').currentTime > 0`);
  await browser.eval("document.getElementById('audio').loop = true; window.source = document.getElementById('audio').src");

  await click("#edit-open");
  await click(pencil);
  assert.equal(await browser.eval("document.getElementById('rename-title').value + '/' + document.getElementById('rename-artist').value"), "One/Test");
  await fillIn("  ", "Test");
  await click("#rename-save");
  assert.equal(await browser.eval(isOpen), true);
  await fillIn(" <b>Eins</b> ", "Ärzte");
  await click("#rename-save");
  await until(`!${isOpen} && ${titles} === '<b>Eins</b>,Two' && ${player} === '<b>Eins</b>/Ärzte/<b>Eins</b>'`);
  // Still the same song: it plays on, and the server has the same file.
  assert.equal(await browser.eval("document.getElementById('audio').src === source && !document.getElementById('audio').paused"), true);
  assert.equal(await browser.eval(`document.activeElement === document.querySelector("${pencil}")`), true);
  assert.deepEqual(fs.readdirSync(path.join(folder, "music")).sort(), ["Test - One.m4a", "Test - Two.mp3"]);

  // Without the server nothing changes, and what was typed stays.
  await browser.cdp("Network.setBlockedURLs", { urls: ["*/api/names"] });
  await click(pencil);
  await fillIn("Lost", "");
  await click("#rename-save");
  await until("document.getElementById('rename-error').textContent.startsWith('Der Server ist nicht erreichbar.')");
  assert.equal(await browser.eval(`${isOpen} + document.getElementById('rename-title').value + ${titles}`), "trueLost<b>Eins</b>,Two");
  await click("#rename-cancel");
  await click("#edit-close");
  await browser.eval("document.getElementById('audio').pause()");

  // Another device changes a name, this one takes it over and keeps it after a restart.
  await fetch("http://127.0.0.1:8447/api/names", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ song: { id: "Test - Two.mp3", title: "Zwei", artist: "" } }),
  });
  await browser.eval("document.getElementById('refresh').click()");
  await until(`${titles} === '<b>Eins</b>,Zwei'`);
  await browser.cdp("Network.setBlockedURLs", { urls: ["*/api/*"] });
  await browser.cdp("Page.reload");
  await until(`${titles} === '<b>Eins</b>,Zwei' && ${player} === '<b>Eins</b>/Ärzte/<b>Eins</b>'`);
});
