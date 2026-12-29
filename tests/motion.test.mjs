// Movements follow the direction, and nothing depends on them.
import assert from "node:assert/strict";
import test from "node:test";
import { startApp } from "./app.mjs";

test("tabs and songs slide in, unless the device asks for less motion", async (t) => {
  const { browser, open, click, until } = await startApp(t, "test-motion", 8440);
  // Where the scripted movements of an element start, read right after the click.
  const starts = (button, element) => browser.eval(`(() => {
    document.querySelector('${button}').click();
    return document.querySelector('${element}').getAnimations().map((move) => move.effect.getKeyframes()[0].transform).join();
  })()`);
  const title = "document.querySelector('#mini .now-title').textContent";
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 2");
  assert.equal(await starts("[data-tab=load]", "[data-panel=load]"), "translateX(32px)");
  await click("#save-all");
  await until("document.querySelectorAll('#device-songs .play').length === 2");
  assert.equal(await starts("[data-tab=songs]", "[data-panel=songs]"), "translateX(-32px)");

  await click("#device-songs .play");
  await until(`${title} === 'One'`);
  await click("#open");
  await browser.sleep(400);
  assert.equal(await starts("#full [data-action=next]", ".big"), "translateX(32px)");
  await browser.sleep(400);
  assert.equal(await starts("#full [data-action=previous]", ".big"), "translateX(-32px)");
  await click("#close");
  await until("!document.getElementById('full').open");

  await browser.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  assert.equal(await starts("[data-tab=load]", "[data-panel=load]"), "");
  await click("#open");
  await click("#close");
  await until("!document.getElementById('full').open");
});
