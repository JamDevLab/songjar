// The button in the settings switches between light and dark.
import assert from "node:assert/strict";
import test from "node:test";
import { startApp } from "./app.mjs";

test("the app follows the device until the button chooses the other colors", async (t) => {
  const { browser, open, click, until } = await startApp(t, "test-theme", 8446);
  const device = (value) => browser.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value }] });
  const bar = "[...document.querySelectorAll('[name=theme-color]')].filter((meta) => matchMedia(meta.media).matches).map((meta) => meta.content).join()";
  const colors = `getComputedStyle(document.body).backgroundColor + getComputedStyle(document.documentElement).colorScheme + ${bar} + document.getElementById('theme').ariaPressed`;
  const light = "rgb(242, 248, 247)light#f2f8f7false";
  const dark = "rgb(11, 31, 35)dark#0b1f23true";
  await device("light");
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 2");
  assert.equal(await browser.eval("document.getElementById('theme').checkVisibility()"), false);
  await click("[data-tab=settings]");
  assert.equal(await browser.eval("document.getElementById('theme').checkVisibility()"), true);
  assert.equal(await browser.eval(colors), light);

  await click("#theme");
  assert.equal(await browser.eval(colors), dark);
  await browser.cdp("Page.reload");
  await until(`${colors} === '${dark}'`);

  // Back to the color of the device, the app follows it again.
  await click("#theme");
  assert.equal(await browser.eval(colors), light);
  await device("dark");
  await until(`${colors} === '${dark}'`);
  await click("#theme");
  assert.equal(await browser.eval(colors), light);
});
