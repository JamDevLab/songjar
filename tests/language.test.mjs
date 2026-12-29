// Every text exists in both languages, and the app starts in the one of the device.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { GERMAN } from "../public/de.js";
import { ROOT } from "../tools/chrome.mjs";
import { startApp } from "./app.mjs";
import { checkTexts, read } from "./texts.mjs";

test("every text has a German translation with the same placeholders", () => {
  const scripts = fs.readdirSync(path.join(ROOT, "public")).filter((name) => name.endsWith(".js") && name !== "de.js");
  const page = read("public/index.html").replace(/<svg[\s\S]*?<\/svg>/g, "");
  checkTexts(GERMAN, {
    scripts: scripts.map((name) => read(`public/${name}`)).join("\n"),
    server: read("server.py") + read("downloads.py"),
    page: page.slice(page.indexOf("<title>")),
    same: ["Enter", "Esc", "SongJar 1.0.1", "© 2026 JamDevLab, AGPL-3.0-or-later"],
  });
});

test("the language follows the device until another one is chosen", async (t) => {
  const { browser, open, click, until } = await startApp(t, "test-language", 8441, { APP_PASSWORD: "secret" }, "en-GB");
  const shown = (language, title, tab) => until(`document.documentElement.lang === '${language}' && document.title === '${title}'
    && document.querySelector('[data-tab=load]').textContent.startsWith('${tab}') && document.querySelector('[rel=manifest]').href.endsWith('${language === "de" ? ".de" : "/manifest"}.webmanifest')`);
  await open();
  await shown("en", "Music", "Load");
  await until("!document.getElementById('login').hidden");
  await browser.eval("document.getElementById('password').value = 'wrong'");
  await click("#log-in");
  await until("document.getElementById('login-error').textContent === 'Wrong password.'");
  await browser.eval("document.getElementById('password').value = 'secret'");
  await click("#log-in");
  await until("document.querySelectorAll('#server-songs .save').length === 2");

  await browser.eval("document.getElementById('language').value = 'de'; document.getElementById('language').dispatchEvent(new Event('change'))");
  await shown("de", "Musik", "Laden");
  await browser.cdp("Page.reload");
  await shown("de", "Musik", "Laden");
  assert.equal(await browser.eval("document.getElementById('language').value"), "de");
});
