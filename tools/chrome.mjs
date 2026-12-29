// Minimal headless Chrome driver over the DevTools protocol (CDP), no npm packages.
// Used by the tests in tests/. Profiles live in .tools/ (git-ignored).
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BROWSERS = [process.env.CHROME, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function launch(profileName = "chrome-tools") {
    const browser = BROWSERS.find(b => b && fs.existsSync(b));
    if (!browser) throw new Error("No Chrome/Chromium found (set the CHROME environment variable).");
    const profile = path.join(ROOT, ".tools", profileName);
    fs.mkdirSync(profile, { recursive: true });
    // Chrome picks a free port and writes it here. With a guessed one, tests running side by side could share a browser.
    const portFile = path.join(profile, "DevToolsActivePort");
    fs.rmSync(portFile, { force: true });
    const proc = spawn(browser, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
        "--no-first-run", "--disable-gpu", "--hide-scrollbars", "--mute-audio", "about:blank"], { stdio: "ignore" });
    process.on("exit", () => proc.kill());

    let targets;
    for (let i = 0; i < 50 && !targets; i++) {
        try {
            const port = fs.readFileSync(portFile, "utf8").split("\n")[0];
            targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        } catch { await sleep(200); }
    }
    if (!targets) throw new Error("Chrome did not start");
    const ws = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener("open", r));
    let id = 0;
    const pending = new Map();
    ws.addEventListener("message", m => {
        const d = JSON.parse(m.data);
        if (d.id && pending.has(d.id)) {
            const [res, rej] = pending.get(d.id);
            pending.delete(d.id);
            d.error ? rej(new Error(d.error.message)) : res(d.result);
        }
    });
    // Without this a crashed browser would let a test wait forever.
    ws.addEventListener("close", () => {
        for (const [, rej] of pending.values()) rej(new Error("Chrome is gone"));
        pending.clear();
    });
    const cdp = (method, params = {}) => new Promise((res, rej) => {
        const n = ++id;
        pending.set(n, [res, rej]);
        ws.send(JSON.stringify({ id: n, method, params }));
    });
    await cdp("Page.enable");
    await cdp("Runtime.enable");

    return {
        cdp,
        sleep,
        async eval(expression) {
            const { result, exceptionDetails } = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
            if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
            return result.value;
        },
        async screenshot(file, width, height, scale = 1) {
            await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
            await sleep(300);
            const { data } = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, Buffer.from(data, "base64"));
            console.log(`Wrote ${path.relative(ROOT, file)}`);
        },
        close: () => proc.kill(),
    };
}
