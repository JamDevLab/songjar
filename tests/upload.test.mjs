// Files chosen on the device go to the server and are saved on the device.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { startApp } from "./app.mjs";

test("chosen files are uploaded and play here, and nothing on the server is overwritten", async (t) => {
  const { browser, folder, open, click, until } = await startApp(t, "test-upload", 8444);
  const music = path.join(folder, "music");
  const chosen = path.join(folder, "chosen");
  fs.mkdirSync(chosen);
  const song = fs.readFileSync(path.join(music, "Test - Two.mp3"));
  const choose = async (...names) => {
    for (const name of names) fs.writeFileSync(path.join(chosen, name), song);
    const { result } = await browser.cdp("Runtime.evaluate", { expression: "document.getElementById('files')" });
    await browser.cdp("DOM.setFileInputFiles", { files: names.map((name) => path.join(chosen, name)), objectId: result.objectId });
  };
  const songs = "[...document.querySelectorAll('#device-songs .title')].map((title) => title.textContent).sort().join()";
  const status = "document.getElementById('status').textContent";
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 2");
  await browser.eval("window.opened = 0; document.getElementById('files').click = () => { opened++; }");
  await click("[data-tab=settings]");
  assert.equal(await browser.eval("document.getElementById('choose-files').checkVisibility()"), true);
  await click("#choose-files");
  assert.equal(await browser.eval("opened"), 1);

  // Decomposed, as Apple devices name their files.
  await choose("Band - Gr\u0075\u0308n.mp3", "Band - Four.MP3");
  await until(`${songs} === 'Four,Grün'.normalize('NFC') && ${status} === '2 Songs auf den Server geladen.'`);
  assert.deepEqual(fs.readdirSync(music).filter((name) => name.startsWith("Band")).sort(), ["Band - Four.MP3", "Band - Gr\u00fcn.mp3"]);
  assert.equal(await browser.eval("document.querySelectorAll('#server-songs .save').length"), 2);

  // The song on the server is another one with the same name, and text is no song.
  fs.writeFileSync(path.join(music, "Test - One.mp3"), "mine");
  await choose("Test - One.mp3", "notes.txt", "Band - Five.mp3");
  await until(`${songs} === 'Five,Four,Grün'.normalize('NFC') && ${status}.startsWith('1 Song auf den Server geladen. 2 Songs wurden nicht hochgeladen. notes.txt: ')`);
  assert.equal(fs.readFileSync(path.join(music, "Test - One.mp3"), "utf8"), "mine");

  await choose("Test - One.mp3");
  await until(`${status} === 'Test - One.mp3: Der Song ist schon auf dem Server.'`);
});
