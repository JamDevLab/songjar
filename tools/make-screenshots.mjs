// Creates docs/screenshots/{en,de}/*.png from the real app with made-up songs. Needs Chrome, ffmpeg and python3.
// Usage: node tools/make-screenshots.mjs
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { launch, ROOT } from "./chrome.mjs";

const PORT = 8439;
const SONGS = [
  ["Demo Artist A - Demo Song 1", 214, "0xff9a5a", "0x2b3a8c"],
  ["Demo Artist B - Demo Song 2", 187, "0xb794f4", "0x1f7a8c"],
  ["Demo Artist C - Demo Song 3", 243, "0x0e666d", "0xffd29d"],
  ["Demo Artist D - Demo Song 4", 201, "0xf25f5c", "0xffe066"],
  ["Demo Artist E - Demo Song 5", 228, "0x247ba0", "0x70c1b3"],
  ["Demo Artist F - Demo Song 6", 176, "0x50514f", "0xf25f5c"],
];

const work = path.join(ROOT, ".tools", "screenshots");
fs.rmSync(work, { recursive: true, force: true });
for (const part of ["music", "data"]) fs.mkdirSync(path.join(work, part), { recursive: true });
for (const [name, seconds, from, to] of SONGS) {
  execFileSync("ffmpeg", ["-loglevel", "error",
    "-f", "lavfi", "-t", String(seconds), "-i", "anullsrc=r=22050:cl=mono",
    "-f", "lavfi", "-i", `gradients=s=600x600:c0=${from}:c1=${to}:x0=0:y0=0:x1=600:y1=600:d=1:r=1`,
    "-map", "0", "-map", "1", "-c:a", "aac", "-b:a", "16k", "-c:v", "mjpeg", "-disposition:v", "attached_pic",
    path.join(work, "music", `${name}.m4a`)]);
}

const server = spawn("python3", [path.join(ROOT, "server.py")], {
  env: { ...process.env, PORT: String(PORT), MUSIC_DIR: path.join(work, "music"), DATA_DIR: path.join(work, "data"), APP_PASSWORD: "demo" },
  stdio: ["ignore", "pipe", "ignore"],
});
process.on("exit", () => server.kill());
await new Promise((resolve, reject) => {
  server.stdout.on("data", (text) => String(text).includes("Serving") && resolve());
  server.once("exit", () => reject(new Error(`The server did not start, is port ${PORT} in use?`)));
});

fs.rmSync(path.join(ROOT, ".tools", "chrome-screenshots"), { recursive: true, force: true });
const browser = await launch("chrome-screenshots");
const click = (selector) => browser.cdp("Runtime.evaluate", { expression: `document.querySelector(${JSON.stringify(selector)}).click()`, userGesture: true });
async function until(expression) {
  for (let i = 0; i < 75; i++) {
    if (await browser.eval(expression).catch(() => false)) return;
    await browser.sleep(200);
  }
  throw new Error(`Timed out: ${expression}`);
}
const { userAgent } = await browser.cdp("Browser.getVersion");

for (const language of ["en", "de"]) {
  const shoot = async (name) => {
    // Animations have to end first.
    await browser.sleep(600);
    await browser.screenshot(path.join(ROOT, "docs", "screenshots", language, `${name}.png`), 375, 760, 2);
  };
  await browser.cdp("Emulation.setUserAgentOverride", { userAgent, acceptLanguage: language });
  await browser.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  await browser.cdp("Network.clearBrowserCookies");
  await browser.cdp("Storage.clearDataForOrigin", { origin: `http://127.0.0.1:${PORT}`, storageTypes: "all" });
  await browser.cdp("Page.navigate", { url: `http://127.0.0.1:${PORT}/` });
  await until("document.body.matches('.locked.no-songs')");
  await shoot("login");
  await browser.eval("document.getElementById('password').value = 'demo'");
  await click("#log-in");
  await until(`document.querySelectorAll('#server-songs .save').length === ${SONGS.length}`);
  await click("#save-all");
  await until(`document.querySelectorAll('#device-songs .length').length === ${SONGS.length} && document.getElementById('server').hidden`);
  await browser.eval("document.querySelectorAll('#device-songs .heart').forEach((heart, i) => [0, 3, 4].includes(i) && heart.click()); document.getElementById('status').textContent = ''");
  await click("#device-songs li:nth-child(2) .play");
  await until("!document.getElementById('audio').paused");
  await browser.eval("document.getElementById('audio').currentTime = 74");
  await shoot("songs");
  await click("#open");
  await shoot("player");
  await click("#close");
  await until("!document.getElementById('full').open");
  await click("#edit-open");
  await browser.eval("document.querySelectorAll('#edit-songs input').forEach((box, i) => [1, 4].includes(i) && box.click())");
  await click("[data-sort=title]");
  await shoot("edit");
}
browser.close();
process.exit(0);
