// A synced device saves every song of the server by itself, others stay as they are.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { startApp } from "./app.mjs";

test("a synced device loads all songs by itself", async (t) => {
  const { browser, folder, open, click, until } = await startApp(t, "test-sync", 8434);
  const songs = "[...document.querySelectorAll('#device-songs .title')].map((title) => title.textContent).sort().join()";
  const menus = "[...document.querySelectorAll('#device-songs .actions')].map((menu) => menu.textContent).join()";
  const refresh = () => browser.eval("document.dispatchEvent(new Event('visibilitychange'))");
  const music = path.join(folder, "music");
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 2");
  await browser.sleep(500);
  assert.equal(await browser.eval(`document.getElementById("sync").checked + ${songs}`), "false");

  await click("#sync");
  await until(`${songs} === 'One,Two' && ${menus} === 'Löschen,Löschen'`);

  // A new song arrives by itself, also after a restart.
  fs.copyFileSync(path.join(music, "Test - Two.mp3"), path.join(music, "Test - Four.mp3"));
  await browser.cdp("Page.reload");
  await until(`${songs} === 'Four,One,Two' && document.getElementById("sync").checked`);

  // Taken from the server elsewhere, a song stays here and can be deleted here.
  fs.rmSync(path.join(music, "Test - Four.mp3"));
  await refresh();
  await until(`${menus}.split(',').sort().join() === 'Löschen,Löschen,Vom Gerät'`);
  assert.equal(await browser.eval(songs), "Four,One,Two");

  // Waiting for the undo, a song must not be loaded again.
  await browser.eval("[...document.querySelectorAll('#device-songs li')].find((row) => row.textContent.includes('One')).querySelector('.all').click()");
  await until(`${songs} === 'Four,Two' && !document.getElementById('undo').hidden`);
  await refresh();
  await browser.sleep(1000);
  assert.equal(await browser.eval(songs), "Four,Two");
  await until("document.getElementById('undo').hidden && document.getElementById('status').textContent.includes('One ist vom Server')");
  assert.deepEqual(fs.readdirSync(music).filter((name) => name.endsWith(".mp3")), ["Test - Two.mp3"]);

  // The edit view offers the same choice.
  await click("#edit-open");
  await click("#edit-songs [aria-label^='Two ']");
  await click("#remove-picked");
  await until("document.getElementById('remove').open");
  assert.equal(await browser.eval("[...document.querySelectorAll('#remove .danger')].filter((button) => !button.hidden).map((button) => button.id).join()"), "remove-both");
  await click("#remove [value='']");
  await click("#edit-close");

  // A new download is not reported as already known, although syncing may save it first.
  const load = () => browser.eval("document.getElementById('link').value = 'https://example.com/song'; document.getElementById('load').click()");
  await browser.eval("window.said = []; new MutationObserver(() => said.push(document.getElementById('status').textContent)).observe(document.getElementById('status'), { childList: true })");
  await load();
  await until(`${songs} === 'Four,Three,Two' && !document.querySelector('.job')`);
  assert.equal(await browser.eval("said.some((text) => text.includes('schon auf dem'))"), false);
  await load();
  await until("said.some((text) => text.includes('schon auf dem'))");

  // Turned off, everything stays and new songs wait for a tap.
  await click("#sync");
  await until(`${menus}.includes('Auch vom Server')`);
  fs.copyFileSync(path.join(music, "Test - Two.mp3"), path.join(music, "Test - Five.mp3"));
  await refresh();
  await until("document.querySelectorAll('#server-songs .save').length === 1");
  await browser.sleep(500);
  assert.equal(await browser.eval(songs), "Four,Three,Two");

  // Deleting everything here leaves the server alone and stops the automatic loading.
  await click("#sync");
  await until(`${songs} === 'Five,Four,Three,Two'`);
  const files = fs.readdirSync(music).sort().join();
  await click("#clear-all");
  await until("document.getElementById('remove').open");
  assert.match(await browser.eval("document.getElementById('remove-hint').textContent"), /^Nur auf diesem Gerät: 1 Song\..*automatische Laden/);
  await click("#remove [value='']");
  assert.equal(await browser.eval(`document.getElementById("sync").checked + ${songs}`), "trueFive,Four,Three,Two");
  // The browser reports a closed dialog late, which must not cancel one opened right after it.
  await click("#clear-all");
  await browser.eval("document.querySelector('#remove [value=\"\"]').click(); document.getElementById('clear-all').click()");
  await browser.sleep(200);
  await click("#remove-device");
  await until(`${songs} === '' && !document.getElementById('undo').hidden`);
  await click("#undo-button");
  await until(`${songs} === 'Five,Four,Three,Two'`);
  await click("#clear-all");
  await click("#remove-device");
  await until("!document.getElementById('undo').hidden");
  await until("document.getElementById('undo').hidden");
  await browser.sleep(500);
  await browser.cdp("Page.reload");
  await until("document.querySelectorAll('#server-songs .save').length === 3 && document.getElementById('clear').hidden");
  await browser.sleep(500);
  assert.equal(await browser.eval(`document.getElementById("sync").checked + ${songs}`), "false");
  assert.equal(fs.readdirSync(music).sort().join(), files);
});
