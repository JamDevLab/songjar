// Without a source the app is a plain player for your own songs.
import assert from "node:assert/strict";
import test from "node:test";
import { startApp } from "./app.mjs";

test("without a source nothing about loading is shown and own songs still work", async (t) => {
  const { browser, open, click, until } = await startApp(t, "test-no-source", 8438, {}, "de", () => {});
  const seen = (selector) => `document.querySelector('${selector}').checkVisibility()`;
  await open();
  await until("document.querySelectorAll('#server-songs .save').length === 2 && document.body.classList.contains('no-source')");
  await browser.cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "/", text: "/" });
  assert.equal(await browser.eval(seen("#device-songs")), true);
  await click("[data-tab=load]");
  await until(`!(${seen("#add")}) && !(${seen("#load-empty")}) && ${seen("#server-songs")}`);
  await click("#save-all");
  await until("document.querySelectorAll('#device-songs .play').length === 2");
  await until(seen("#load-empty"));
  await click("[data-tab=settings]");
  assert.equal(await browser.eval("[...document.querySelectorAll('.needs-source')].some((part) => part.checkVisibility())"), false);
  assert.equal(await browser.eval(seen("#sync")), true);
});
