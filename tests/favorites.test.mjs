// Hearts mark favorites. A song started among them is followed by favorites only.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { startApp } from "./app.mjs";

test("favorites are kept, filtered and played on their own", async (t) => {
  const { browser, folder, open, click, until } = await startApp(t, "test-favorites", 8439);
  const music = path.join(folder, "music");
  fs.copyFileSync(path.join(music, "Test - Two.mp3"), path.join(music, "Test - Zero.mp3"));
  const titles = "[...document.querySelectorAll('#device-songs .title')].map((title) => title.textContent).join()";
  const hearts = "[...document.querySelectorAll('#device-songs .heart')].map((heart) => heart.ariaPressed).join()";
  const title = "document.querySelector('#mini .now-title').textContent";
  const playing = "!document.getElementById('audio').paused";
  const next = () => click("#mini [data-action=next]");
  const heart = (song) => click(`#device-songs [aria-label="${song} als Favorit"]`);
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 3");
  await click("#save-all");
  await until(`${titles} === 'One,Two,Zero' && document.getElementById('filter').hidden`);

  await heart("One");
  await heart("Zero");
  assert.equal(await browser.eval(hearts), "true,false,true");
  assert.equal(await browser.eval("document.getElementById('mini').hidden"), true);

  // Looking at the favorites changes nothing for the song that plays.
  await click("#device-songs li:nth-child(2) .play");
  await until(`${title} === 'Two' && ${playing}`);
  await click("#filter");
  assert.equal(await browser.eval(`${titles} + ${title} + ${playing}`), "One,ZeroTwotrue");

  await click("#device-songs .play");
  await until(`${title} === 'One'`);
  await next();
  await until(`${title} === 'Zero'`);

  // Losing its heart, the current song plays on and only then drops out.
  await click("#favorite");
  assert.equal(await browser.eval(`${titles} + ${title} + ${playing}`), "OneZerotrue");
  await next();
  await until(`${title} === 'One'`);
  await next();
  await until(`${title} === 'One'`);
  await browser.eval("document.getElementById('audio').pause()");

  await browser.cdp("Page.reload");
  await until(`${titles} === 'One' && ${title} === 'One' && document.getElementById('favorite').ariaPressed === 'true'`);
  await click("#filter");
  assert.equal(await browser.eval(`${titles} + ${hearts}`), "One,Two,Zerotrue,false,false");
  await click("#device-songs .play");
  await next();
  await until(`${title} === 'Two'`);
  await click("#favorite");
  assert.equal(await browser.eval(hearts), "true,true,false");
});

test("shared favorites reach other devices, also after changes without a connection", async (t) => {
  const { browser, folder, open, click, until } = await startApp(t, "test-shared-favorites", 8445);
  const hearts = "[...document.querySelectorAll('#device-songs .heart')].map((heart) => heart.ariaPressed).join()";
  const heart = (song) => click(`#device-songs [aria-label="${song} als Favorit"]`);
  const file = path.join(folder, "data/favorites.json");
  const onServer = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).join() : "";
  const arrives = async (expected) => {
    for (let i = 0; i < 50 && onServer() !== expected; i++) await browser.sleep(100);
    assert.equal(onServer(), expected);
  };
  // Another device that has it turned on.
  const other = (changes) => fetch("http://127.0.0.1:8445/api/favorites", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ changes }),
  });
  const reopen = () => browser.eval("document.getElementById('refresh').click()");
  await browser.cdp("Network.enable");
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 2");
  await click("#save-all");
  await until(`${hearts} === 'false,false'`);

  // Turned off, a heart stays on this device.
  await heart("One");
  await browser.sleep(500);
  assert.equal(onServer(), "");

  // Turned on, both lists come together.
  await other({ "Test - Two.mp3": true, "Elsewhere.mp3": true });
  await click("#sync-favorites");
  await until(`${hearts} === 'true,true'`);
  await arrives("Elsewhere.mp3,Test - One.m4a,Test - Two.mp3");
  await heart("One");
  await arrives("Elsewhere.mp3,Test - Two.mp3");

  // Without a connection both devices change something, and neither change is lost, not even after a restart.
  await browser.cdp("Network.setBlockedURLs", { urls: ["*/api/favorites"] });
  await heart("One");
  await other({ "Test - Two.mp3": false });
  await browser.cdp("Page.reload");
  await until(`${hearts} === 'true,true'`);
  assert.equal(onServer(), "Elsewhere.mp3");
  await browser.cdp("Network.setBlockedURLs", { urls: [] });
  await reopen();
  await until(`${hearts} === 'true,false'`);
  await arrives("Elsewhere.mp3,Test - One.m4a");

  // Turned off again, this device keeps its favorites and no longer changes the shared ones.
  await click("#sync-favorites");
  await heart("One");
  await reopen();
  await browser.sleep(500);
  assert.equal(await browser.eval(hearts), "false,false");
  assert.equal(onServer(), "Elsewhere.mp3,Test - One.m4a");
});
