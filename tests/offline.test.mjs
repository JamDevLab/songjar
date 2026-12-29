// The core promise: save two songs, lose the server, restart the app, both songs still play in turn.
import assert from "node:assert/strict";
import test from "node:test";
import { startApp } from "./app.mjs";

test("saved songs play without the server", async (t) => {
  const { browser, open, click, until, stopServer } = await startApp(t, "test-offline", 8429);
  await browser.cdp("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.lockScreen = {};
    const original = MediaSession.prototype.setActionHandler;
    MediaSession.prototype.setActionHandler = function (action, handler) {
      window.lockScreen[action] = handler;
      original.call(this, action, handler);
    };` });
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 2");
  await click("#save-all");
  await until("document.querySelectorAll('#device-songs .play').length === 2");

  // Hold and drag sorts, a quick swipe does not, and letting go starts no song.
  const titles = "[...document.querySelectorAll('#device-songs .text')].map((text) => text.firstChild.textContent).join()";
  await browser.cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
  const touch = (type, x, y) => browser.cdp("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  async function dragFirstDown(hold) {
    const [x, y, height] = await browser.eval(`(() => {
      const box = document.querySelector("#device-songs .play").getBoundingClientRect();
      return [box.x + 80, box.y + box.height / 2, box.height];
    })()`);
    await touch("touchStart", x, y);
    await browser.sleep(hold);
    for (const part of [0.3, 0.6, 0.9]) await touch("touchMove", x, y + height * part);
    await browser.sleep(100);
    await touch("touchEnd");
    await browser.sleep(100);
  }
  await dragFirstDown(50);
  assert.equal(await browser.eval(titles), "One,Two");
  await dragFirstDown(300);
  assert.equal(await browser.eval(titles), "Two,One");
  assert.equal(await browser.eval("document.getElementById('mini').hidden"), true);
  await browser.cdp("Emulation.setTouchEmulationEnabled", { enabled: false });

  await browser.eval("navigator.serviceWorker.ready.then(() => true)");

  // Songs saved by an earlier version have no length yet.
  await browser.eval(`import("/store.js").then(async ({ allSongs, saveSong }) => {
    for (const { length, ...song } of await allSongs()) await saveSong(song);
    return true;
  })`);

  await stopServer();
  await browser.cdp("Page.reload");
  await until("document.getElementById('status')?.textContent.startsWith('Server nicht erreichbar')");
  await until("document.querySelectorAll('#device-songs .play').length === 2");
  assert.equal(await browser.eval("document.getElementById('mini').hidden"), true);
  await until("[...document.querySelectorAll('#device-songs .length')].map((length) => length.textContent).join() === '0:02,0:02'");

  // The order survives the restart, and the keyboard changes it back.
  assert.equal(await browser.eval(titles), "Two,One");
  await browser.eval("document.querySelectorAll('#device-songs .play')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }))");
  assert.equal(await browser.eval(titles), "One,Two");

  await click("#device-songs .play");
  const log = "document.getElementById('log').textContent";
  await until(`/Spielt: One.*Titel zu Ende.*Spielt: Two.*Titel zu Ende.*Spielt: One/.test(${log})`);
  assert.doesNotMatch(await browser.eval(log), /fehl/i);

  const title = "document.querySelector('#mini .now-title').textContent";
  const audio = "document.getElementById('audio')";
  await click("[data-action=toggle]");
  await until(`${audio}.paused && document.querySelector('[data-action=toggle]').ariaLabel === 'Abspielen'`);
  await browser.eval("lockScreen.nexttrack()");
  await until(`${title} === 'Two' && navigator.mediaSession.metadata.title === 'Two'`);
  await browser.eval("lockScreen.previoustrack()");
  await until(`${title} === 'One'`);
  await click("#mini [data-action=next]");
  await until(`${title} === 'Two'`);
  await click("#mini [data-action=previous]");
  await until(`${title} === 'One'`);
  assert.equal(await browser.eval("lockScreen.seekforward === null && lockScreen.seekbackward === null"), true);

  await browser.eval("lockScreen.pause()");
  await until(`${audio}.paused && ${audio}.duration > 1`);
  await browser.eval(`(() => {
    const seek = document.getElementById("seek");
    seek.value = 1;
    seek.dispatchEvent(new Event("input"));
    seek.dispatchEvent(new Event("change"));
  })()`);
  await until(`${audio}.currentTime === 1 && document.getElementById('elapsed').textContent === '0:01'`);

  // After a restart the last song waits where it stopped.
  await browser.cdp("Page.reload");
  await until(`${title} === 'One' && ${audio}.paused && ${audio}.currentTime === 1`);

  // Entries of the log from here on, as "One,Two".
  const played = "[...document.querySelectorAll('#log li')].map((line) => line.textContent.split('Spielt: ')[1]).filter(Boolean).join()";
  const repeat = (label) => until(`document.querySelector('[data-action=repeat]').ariaLabel === 'Wiederholen: ${label}'`);
  await click("[data-action=repeat]");
  await repeat("dieser Song");
  await click("#mini [data-action=toggle]");
  await until(`${played}.startsWith('One,One')`);
  await click("[data-action=repeat]");
  await repeat("aus");
  await until(`${title} === 'One' && ${audio}.paused && ${played}.endsWith('Two')`);

  // The edit view sorts by itself, by handle at once and by keyboard, and takes the automatic sorting back.
  await click("#edit-open");
  await click("[data-sort=title]");
  assert.equal(await browser.eval(titles), "One,Two");
  await browser.cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
  const [x, y] = await browser.eval("(() => { const box = document.querySelector('#edit-songs .handle').getBoundingClientRect(); return [box.x + 20, box.y + 20]; })()");
  await touch("touchStart", x, y);
  for (const move of [20, 40, 60]) await touch("touchMove", x, y + move);
  await browser.sleep(100);
  await touch("touchEnd");
  await browser.cdp("Emulation.setTouchEmulationEnabled", { enabled: false });
  await until(`${titles} === 'Two,One'`);
  // Scripted clicks come without a touch, so the pause after a drop swallows them.
  await browser.sleep(450);
  await click("[data-sort=artist]");
  assert.equal(await browser.eval(titles), "One,Two");
  await click("#sort-undo");
  assert.equal(await browser.eval(titles), "Two,One");
  await browser.eval("document.querySelectorAll('#edit-songs .handle')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))");
  assert.equal(await browser.eval(titles), "One,Two");
  await click("#edit-close");

  // Shuffled, every song plays once, starting with the chosen one.
  await click("[data-action=shuffle]");
  await click("#device-songs li:nth-child(2) .play");
  await until(`${title} === 'Two' && ${audio}.paused && ${played}.endsWith('Two,Two,One')`);

  await click("#open");
  await until("document.getElementById('full').open");
  // The server is gone, so only the device is offered.
  await click("#close");
  await click("#edit-open");
  await until("document.getElementById('edit').open");
  await click("#edit-songs [aria-label^='Two ']");
  await click("#remove-picked");
  await until("document.getElementById('remove').open && document.getElementById('remove-server').hidden");
  await click("#remove-device");
  await until("document.querySelectorAll('#device-songs .play').length === 1");
  assert.equal(await browser.eval("document.getElementById('mini').hidden && !document.getElementById('full').open"), true);
  // Without songs there is nothing to edit.
  await click("#edit-songs [aria-label^='One ']");
  await click("#remove-picked");
  await click("#remove-device");
  await until("!document.getElementById('edit').open && document.getElementById('edit-open').hidden");
});
