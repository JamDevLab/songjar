// Starts a copy of the app with a stand-in for the source of songs, plus a fresh browser.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { launch, ROOT } from "../tools/chrome.mjs";

const standIn = (folder) => fs.cpSync(path.join(ROOT, "tests", "standin"), path.join(folder, "sources", "standin"), { recursive: true });

// The source is a function that puts one into the folder of the copy.
export async function startApp(t, name, port, env = {}, language = "de", source = standIn) {
  const folder = path.join(ROOT, ".tools", name);
  const profile = `${name}-chrome`;
  for (const old of [folder, path.join(ROOT, ".tools", profile)]) fs.rmSync(old, { recursive: true, force: true });
  for (const part of ["music", "data"]) fs.mkdirSync(path.join(folder, part), { recursive: true });
  for (const part of ["server.py", "covers.py", "login.py", "downloads.py", "favorites.py", "names.py", "public"]) {
    fs.cpSync(path.join(ROOT, part), path.join(folder, part), { recursive: true });
  }
  source(folder);
  for (const [song, frequency] of [["Test - One.m4a", 440], ["Test - Two.mp3", 660]]) {
    execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=2`, path.join(folder, "music", song)]);
  }

  const server = spawn("python3", [path.join(folder, "server.py")], {
    env: { ...process.env, PORT: port, ...env }, stdio: ["ignore", "pipe", "ignore"],
  });
  t.after(() => server.kill());
  await new Promise((resolve, reject) => {
    server.stdout.on("data", (text) => String(text).includes("Serving") && resolve());
    server.once("exit", () => reject(new Error(`The server did not start, is port ${port} in use?`)));
  });
  const browser = await launch(profile);
  t.after(() => browser.close());
  // Most tests read the German texts, so they check the translation as well.
  const { userAgent } = await browser.cdp("Browser.getVersion");
  await browser.cdp("Emulation.setUserAgentOverride", { userAgent, acceptLanguage: language });
  const app = {
    browser,
    folder,
    open: () => browser.cdp("Page.navigate", { url: `http://127.0.0.1:${port}/` }),
    // Clicks count as user gestures, otherwise the browser refuses to play audio.
    click: (selector) => browser.cdp("Runtime.evaluate", { expression: `document.querySelector(${JSON.stringify(selector)}).click()`, userGesture: true }),
    async press(key, modifiers = 0) {
      const text = { Enter: "\r", " ": " ", "/": "/" }[key];
      const code = { Enter: 13, Escape: 27, " ": 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[key] ?? 0;
      await browser.cdp("Input.dispatchKeyEvent", { type: "keyDown", key, text, modifiers, windowsVirtualKeyCode: code });
      await browser.cdp("Input.dispatchKeyEvent", { type: "keyUp", key, modifiers, windowsVirtualKeyCode: code });
    },
    async until(expression) {
      for (let i = 0; i < 75; i++) {
        if (await browser.eval(expression).catch(() => false)) return;
        await browser.sleep(200);
      }
      throw new Error(`Timed out: ${expression}\n${await browser.eval("document.body.innerText + document.getElementById('log').textContent")}`);
    },
    async stopServer() {
      const stopped = new Promise((resolve) => server.once("exit", resolve));
      server.kill();
      await stopped;
    },
  };
  return app;
}
