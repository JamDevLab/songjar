import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { startApp } from "./app.mjs";

test("the app asks for the password once, and failed downloads can be repeated", async (t) => {
  const { browser, folder, open, click, until } = await startApp(t, "test-password", 8432, { APP_PASSWORD: "geheim" });
  await open();
  const login = async (password) => {
    await until("!document.getElementById('login').hidden && document.getElementById('add').hidden && document.getElementById('server').hidden && !document.getElementById('log-in').disabled");
    await browser.eval(`document.getElementById("password").value = ${JSON.stringify(password)}`);
    await click("#log-in");
  };
  await login("falsch");
  await until("document.getElementById('login-error').textContent === 'Das Passwort stimmt nicht.'");
  assert.equal(await browser.eval("document.querySelectorAll('#server-songs .save').length"), 0);
  // A new device shows nothing but the login.
  const seen = (selector) => browser.eval(`document.querySelector("${selector}").checkVisibility()`);
  assert.deepEqual([await seen("#login .welcome"), await seen("#login h2"), await seen("#tabs")], [true, false, false]);
  await click("#show-password");
  assert.equal(await browser.eval("document.getElementById('password').type"), "text");
  await login("geheim");
  await until("document.getElementById('login').hidden && document.querySelectorAll('#server-songs .save').length === 2");

  await browser.cdp("Page.reload");
  await until("document.querySelectorAll('#server-songs .save').length === 2");
  assert.equal(await browser.eval("document.getElementById('login').hidden"), true);
  await click("#server-songs .save");
  await until("/^1 Song, .* MB\\./.test(document.getElementById('storage').textContent)");

  // With saved songs the login leaves the player usable.
  await browser.cdp("Network.clearBrowserCookies");
  await browser.cdp("Page.reload");
  await until("document.body.classList.contains('locked') && document.querySelector('#device-songs .play')");
  assert.deepEqual([await seen("#login .welcome"), await seen("#login h2"), await seen("#tabs"), await seen("#device-songs .play")], [false, true, true, true]);
  await login("geheim");
  await until("document.getElementById('login').hidden && document.getElementById('password').type === 'password'");

  const broken = path.join(folder, "data/broken");
  fs.writeFileSync(broken, "");
  await browser.eval("document.getElementById('link').value = 'https://example.com/song'");
  await click("#load");
  await until("document.querySelector('.job.failed')?.textContent.includes('broken')");
  fs.rmSync(broken);
  await click(".job.failed [aria-label$='noch einmal laden']");
  await until("!document.querySelector('.job') && document.getElementById('device-songs').textContent.includes('Three')");
});
