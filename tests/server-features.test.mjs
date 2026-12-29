import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { startApp } from "./app.mjs";

test("a link becomes a song with a cover, and app updates arrive", async (t) => {
  const { browser, folder, open, click, press, until } = await startApp(t, "test-features", 8430);
  await open();
  // Songs on the server have their own tab, so they do not make the list on this device longer.
  const visible = (selector) => browser.eval(`document.querySelector(${JSON.stringify(selector)}).offsetParent !== null`);
  await until("document.getElementById('server-count').textContent === '2'");
  assert.deepEqual([await visible("#device-songs"), await visible("#server-songs")], [true, false]);
  await click("[data-tab=load]");
  assert.deepEqual([await visible("#device-songs"), await visible("#server-songs")], [false, true]);

  await browser.eval("document.getElementById('link').value = 'https://other.example/song'");
  await click("#load");
  await until("document.getElementById('add-error').textContent.includes('Unknown link.')");
  // Words are searched while typing. A tap on a song found loads it like a link.
  const type = (text) => browser.eval(`(() => {
    document.getElementById("link").value = ${JSON.stringify(text)};
    document.getElementById("link").dispatchEvent(new Event("input"));
  })()`);
  await type("none");
  await until("document.getElementById('results').textContent === 'Nichts gefunden.'");
  await type("down");
  await until("document.getElementById('add-error').textContent.includes('Die Suche antwortet nicht') && !document.querySelector('#results li')");
  await type("Three");
  assert.equal(await browser.eval("document.getElementById('load').textContent"), "Suchen");
  await until("document.querySelector('#results small')?.textContent === 'Shared · 3:52'");
  // The keyboard alone is enough: "/" leads to the field, Escape empties it, arrows and Enter pick a song.
  await click("[data-tab=songs]");
  await press("/");
  assert.equal(await browser.eval("document.activeElement.id"), "link");
  await press("Escape");
  assert.equal(await browser.eval("document.getElementById('link').value + document.querySelectorAll('#results li').length"), "0");
  await type("Three");
  await until("document.querySelector('#results button')");
  await press("ArrowDown");
  assert.equal(await browser.eval("document.activeElement.closest('ul').id"), "results");
  await press("ArrowUp");
  assert.equal(await browser.eval("document.activeElement.id"), "link");
  await press("ArrowDown");
  await press("Enter");
  await until("document.querySelector('#results [aria-disabled=true]') === document.activeElement");
  await click("#clear-link");
  assert.equal(await browser.eval("document.getElementById('link').value + document.querySelectorAll('#results li').length + document.getElementById('clear-link').hidden"), "0true");
  await until("document.querySelector('.job.running progress')?.value === 50");
  await click("[data-tab=songs]");
  // A pasted link ends up on this device without another tap.
  await until("document.querySelector('#device-songs img')?.naturalWidth === 600 && document.querySelector('#device-songs img').src.startsWith('blob:')");
  await until("!document.querySelector('.job')");
  assert.match(await browser.eval("document.querySelector('#device-songs .length').textContent"), /^0:0\d$/);
  // Loading the same song again says so, and the message goes by itself.
  await type("Three");
  await until("document.querySelector('#results button')");
  await click("#results button");
  await click("#clear-link");
  await until("document.getElementById('status').textContent.endsWith('ist schon auf dem Gerät.')");
  await until("document.getElementById('status').textContent === '' && !document.querySelector('.job')");
  await click("#device-songs .play");
  await until("navigator.mediaSession.metadata?.title === 'Three'");
  assert.deepEqual(await browser.eval("navigator.mediaSession.metadata.artwork.map((image) => [image.src.split(':')[0], image.sizes])"), [["blob", "600x600"]]);

  // Right after a click on a song, space pauses it instead of starting it again.
  const paused = "document.getElementById('audio').paused";
  await browser.eval(`(() => {
    const play = document.querySelector("#device-songs .play");
    play.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 2 }));
    play.focus();
  })()`);
  await until(`!${paused}`);
  await press(" ");
  await until(paused);
  await press("ArrowLeft");
  await until("document.getElementById('audio').currentTime === 0");
  await press("ArrowRight");
  await until("document.getElementById('audio').currentTime === document.getElementById('audio').duration");
  await browser.sleep(300);
  assert.equal(await browser.eval(paused), true);
  const shift = 8;
  await press("ArrowRight", shift);
  await until(`!${paused}`);
  // In a text field every key types.
  await press("/");
  await press(" ");
  assert.equal(await browser.eval(`document.getElementById("link").value === " " && !${paused}`), true);
  await press("Escape");

  await click("#search-toggle");
  const search = (text) => browser.eval(`(() => {
    const field = document.getElementById("search");
    field.value = ${JSON.stringify(text)};
    field.dispatchEvent(new Event("input"));
  })()`);
  const titles = "[...document.querySelectorAll('main .song .text')].map((text) => text.firstChild.textContent).join()";
  const found = "document.getElementById('device-songs').innerText";
  await search("test two");
  assert.equal(await browser.eval(found), "Kein Treffer.");
  await search("SHÁRED thr");
  assert.match(await browser.eval(found), /Three/);
  await click("#search-toggle");
  assert.equal(await browser.eval(titles), "Three,One,Two");

  // Canceling keeps everything, deleting on the server leaves the device alone.
  const files = () => fs.readdirSync(path.join(folder, "music")).filter((name) => !name.startsWith(".")).sort();
  await click("#server-songs [aria-label='One löschen']");
  await click("#remove [value='']");
  // The dialog reports "close" a moment later. Faster than any finger, the next click would get that answer.
  await browser.sleep(100);
  assert.equal(files().length, 3);
  // A deletion waits while it can be undone. Leaving the app does it at once.
  const offered = "!document.getElementById('undo').hidden";
  const leaveApp = () => browser.eval(`(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
  })()`);
  await click("#server-songs [aria-label='One löschen']");
  await until("document.getElementById('remove').open && document.getElementById('remove-device').hidden");
  await click("#remove-server");
  await until(`${titles} === 'Three,Two' && ${offered}`);
  assert.equal(await browser.eval("document.getElementById('undo-text').textContent"), "Vom Server gelöscht: One");
  await click("#undo-button");
  await until(`${titles} === 'Three,One,Two' && !${offered}`);
  assert.equal(files().length, 3);
  await click("#server-songs [aria-label='One löschen']");
  await click("#remove-server");
  await until(`${titles} === 'Three,Two' && ${offered}`);
  assert.equal(files().length, 3);
  // Without a tap it goes through by itself.
  await until(`!${offered}`);
  await until("document.getElementById('status').textContent.includes('One ist vom Server gelöscht')");
  assert.equal(files().length, 2);
  await click("#edit-songs [aria-label^='Three ']");
  await click("#remove-picked");
  await click("#remove-server");
  await until(offered);
  await leaveApp();
  await until("document.getElementById('status').textContent.includes('Three ist vom Server gelöscht')");
  assert.deepEqual(files(), ["Test - Two.mp3"]);
  assert.equal(await browser.eval(titles), "Three,Two");

  // Swiping a song to the left opens its menu. The tap that closes it starts no song.
  await click("[data-tab=load]");
  await click("#server-songs .save");
  await until("document.querySelectorAll('#device-songs .play').length === 2");
  await click("[data-tab=songs]");
  await browser.cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
  const touch = (type, x, y) => browser.cdp("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const middle = (selector) => browser.eval(`(() => {
    const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2];
  })()`);
  const row = (name) => browser.eval(`[...document.querySelectorAll("#device-songs li")].findIndex((row) => row.textContent.includes("${name}")) + 1`);
  async function tap(selector) {
    const [x, y] = await middle(selector);
    await touch("touchStart", x, y);
    await touch("touchEnd");
    await browser.sleep(450);
  }
  async function swipe(selector) {
    const [x, y] = await middle(selector);
    await touch("touchStart", x, y);
    for (const move of [30, 80, 130]) await touch("touchMove", x - move, y);
    await touch("touchEnd");
    await browser.sleep(450);
  }
  const song = path.join(folder, "music/Test - Two.mp3");
  const backup = fs.readFileSync(song);
  const two = `#device-songs li:nth-child(${await row("Two")})`;
  const three = `#device-songs li:nth-child(${await row("Three")})`;
  // The songs are short, so one that still plays would go on to the next by itself.
  await browser.eval("document.getElementById('audio').pause()");
  const menus = "document.querySelectorAll('.swiped').length";
  for (const target of [two, three]) {
    await swipe(`${two} .play`);
    assert.equal(await browser.eval(menus), 1);
    await tap(`${target} .play`);
    assert.equal(await browser.eval(menus), 0);
  }
  assert.equal(await browser.eval(paused), true);
  // Three is gone from the server, so only the device is offered.
  await swipe(`${three} .play`);
  assert.equal(await browser.eval(`document.querySelector("${three} .actions").innerText.trim()`), "Vom Gerät");
  await tap(`${three} .play`);
  await swipe(`${two} .play`);
  await tap(`${two} .actions .all`);
  await until(`document.querySelectorAll('#device-songs .play').length === 1 && ${offered}`);
  await tap("#undo-button");
  await until("document.querySelectorAll('#device-songs .play').length === 2");
  assert.deepEqual(files(), ["Test - Two.mp3"]);
  await swipe(`${two} .play`);
  await tap(`${two} .actions .all`);
  await until(`document.querySelectorAll('#device-songs .play').length === 1 && ${offered}`);
  await leaveApp();
  await until("document.getElementById('status').textContent.includes('Two ist vom Server gelöscht')");
  assert.deepEqual(files(), []);
  fs.writeFileSync(song, backup);
  await browser.cdp("Emulation.setTouchEmulationEnabled", { enabled: false });

  // While a song is loaded the update waits for a tap.
  const change = (color) => fs.appendFileSync(path.join(folder, "public/style.css"), `\nh1 { color: ${color}; }\n`);
  const color = "getComputedStyle(document.querySelector('h1')).color";
  await browser.eval("navigator.serviceWorker.ready.then(() => true)");
  await browser.cdp("Page.reload");
  await until("navigator.serviceWorker.controller && document.querySelector('#device-songs .play')");
  await click("#device-songs .play");
  await until("!document.getElementById('mini').hidden");
  change("rgb(1, 2, 3)");
  await browser.eval("navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => true)");
  await until("!document.getElementById('update').hidden");
  assert.notEqual(await browser.eval(color), "rgb(1, 2, 3)");
  await click("#update");
  await until(`${color} === 'rgb(1, 2, 3)'`);

  // Idle, it installs by itself.
  await until("navigator.serviceWorker.controller && document.querySelector('#device-songs .play')");
  change("rgb(4, 5, 6)");
  await browser.eval("navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => true)");
  await until(`${color} === 'rgb(4, 5, 6)'`);
  assert.equal(await browser.eval("caches.keys().then((names) => names.length)"), 1);

  // Several ticked songs go together. What the server cannot delete stays ticked and says why.
  await until("document.querySelector('#server-songs .save')");
  await click("#server-songs .save");
  await until("document.querySelectorAll('#device-songs .play').length === 2");
  await click("#edit-open");
  await click("#edit-songs [aria-label^='Two ']");
  await click("#edit-songs [aria-label^='Three ']");
  assert.equal(await browser.eval("document.getElementById('remove-picked').textContent"), "2 Songs löschen");
  await click("[data-sort=title]");
  assert.equal(await browser.eval("document.querySelectorAll('#edit-songs :checked').length"), 2);
  const removeBoth = async () => {
    await click("#remove-picked");
    assert.equal(await browser.eval("document.getElementById('remove-title').textContent"), "2 Songs löschen?");
    assert.match(await browser.eval("document.getElementById('remove-hint').textContent"), /1 von 2/);
    await click("#remove-both");
  };
  // Titles sort Three before Two. Two comes first here, so the failure happens before anything is gone.
  await click("#sort-undo");
  await click("[data-sort=artist]");
  await browser.eval("document.querySelectorAll('#edit-songs .handle')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))");
  assert.match(await browser.eval("document.querySelector('#edit-songs li').textContent"), /Two/);
  fs.chmodSync(path.join(folder, "music"), 0o555);
  await removeBoth();
  await until(offered);
  // All songs are gone from the edit view, so it closes and the message has to stay visible.
  assert.equal(await browser.eval("document.getElementById('undo').parentElement.tagName"), "BODY");
  await leaveApp();
  await until("document.getElementById('edit-status').textContent.includes('Two ist noch auf dem Server')");
  fs.chmodSync(path.join(folder, "music"), 0o755);
  await until("!document.getElementById('remove-picked').disabled && document.querySelectorAll('#edit-songs :checked').length === 2");
  await removeBoth();
  await until(offered);
  await leaveApp();
  await until("document.getElementById('status').textContent === 'Die Songs sind vom Server gelöscht.'");
  await until("!document.getElementById('edit').open && !document.querySelector('#device-songs .play')");
  assert.deepEqual(files(), []);
});
