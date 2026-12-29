// Several songs found can be loaded one after the other, and messages leave the player free.
import assert from "node:assert/strict";
import test from "node:test";
import { startApp } from "./app.mjs";

test("songs found stay after a tap, and all chosen ones arrive on the device", async (t) => {
  const { browser, open, click, until } = await startApp(t, "test-search", 8448);
  const titles = "[...document.querySelectorAll('#device-songs .title')].map((title) => title.textContent).sort().join()";
  const picked = "[...document.querySelectorAll('#results button')].map((button) => button.ariaDisabled).join()";
  await browser.cdp("Network.enable");
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 2");
  await click("[data-tab=load]");
  assert.equal(await browser.eval("document.getElementById('clear-link').checkVisibility()"), false);
  await browser.eval("document.getElementById('link').value = 'both'; document.getElementById('link').dispatchEvent(new Event('input'))");
  await until("document.querySelectorAll('#results button').length === 2");

  // Refused, a song can be chosen again.
  await browser.cdp("Network.setBlockedURLs", { urls: ["*/api/downloads"] });
  await click("#results li:first-child button");
  await until("document.getElementById('add-error').textContent !== '' && document.querySelector('#results button').ariaDisabled === 'false'");
  await browser.cdp("Network.setBlockedURLs", { urls: [] });

  // An answer from before the taps arrives after them and does not know the new downloads.
  await browser.eval(`(() => {
    const real = window.fetch;
    window.fetch = async (...args) => {
      window.fetch = real;
      const response = await real(...args);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      window.late = true;
      return response;
    };
    document.dispatchEvent(new Event("visibilitychange"));
  })()`);
  await click("#results li:first-child button");
  await click("#results li:last-child button");
  await until(`${picked} === 'true,true' && document.querySelectorAll('.job').length === 2`);
  // A second tap loads nothing twice.
  await click("#results li:first-child button");
  await until("window.late");
  assert.equal(await browser.eval("document.querySelectorAll('.job').length"), 2);
  await until(`${titles} === 'Five,Four'`);
  assert.equal(await browser.eval(`document.getElementById('link').value + ${picked}`), "bothtrue,true");
  await click("#clear-link");
  assert.equal(await browser.eval("document.getElementById('link').value + document.querySelectorAll('#results li').length + document.activeElement.id"), "0link");

  await click("[data-tab=songs]");
  await click("#device-songs li:first-child .play");
  await until("!document.getElementById('mini').hidden");
  await click("#device-songs li:last-child .actions button");
  await until("!document.getElementById('undo').hidden");
  await browser.sleep(400);
  assert.equal(await browser.eval("document.getElementById('undo').getBoundingClientRect().bottom < document.getElementById('mini').getBoundingClientRect().top"), true);
});
