// Sends links to the server, shows its download queue and saves the results of pasted links on this device.
import { postJson, request } from "./api.js";
import { t } from "./i18n.js";
import { connectSearch, isLink } from "./search.js";
import { connectSource } from "./source.js";
import { $, iconButton, make } from "./view.js";

const ACTIVE = ["queued", "running"];

// Links pasted here, as { job id: [files already saved] }. Kept across restarts, because iOS may close the app
// while the server still loads.
const own = JSON.parse(localStorage.getItem("own-downloads") ?? "{}");
const storeOwn = () => localStorage.setItem("own-downloads", JSON.stringify(own));

const STEPS = {
  search: t("Looking for the matching song…"),
  prepare: t("Preparing the download…"),
  save: t("Saving…"),
};
const WAIT_MS = 3200;

function describe(job, waiting) {
  if (job.state === "queued") return waiting ? t(waiting) : t("Waiting");
  if (job.state === "running") return [job.position, STEPS[job.step] ?? t("Loading… {percent}%", job)].filter(Boolean).join(" · ");
  if (job.state === "failed") {
    const error = t(job.error);
    return job.saved ? t("{count} loaded, then an error: {error}", { count: job.saved, error }) : t("Error: {error}", { error });
  }
  if (own[job.id]) {
    const open = job.files.filter((file) => !own[job.id].includes(file)).length;
    if (!open) return t("Saved");
    return open === 1 ? t("Loading onto the device, keep the app open") : t("{count} more songs to load onto the device, keep the app open", { count: open });
  }
  if (!job.saved) return t("Already on the server");
  return job.saved === 1 ? t("On the server") : t("{count} songs on the server", { count: job.saved });
}

function describeKnown(job, count) {
  if (job.files.length === 1) return t("{title} is already on this device.", job);
  if (count === job.files.length) return t("All {count} songs are already on this device.", { count });
  return t("Saved. {count} of {total} songs were already on this device.", { count, total: job.files.length });
}

export function connectDownloads({ onSaved, isOnDevice, isSynced, saveToDevice, tell }) {
  let saved = 0;
  let timer;
  let saving = false;
  let latest = 0;
  const tried = new Set();
  const failed = new Set();
  // How many songs of a job were on this device before, as { job id: count }.
  const known = {};
  const isMoving = (job) => own[job.id] && job.files.some((file) => !own[job.id].includes(file) && !failed.has(file));

  async function saveOwn(jobs) {
    if (saving) return;
    saving = true;
    let changed = false;
    for (const job of jobs) {
      for (const file of job.files) {
        if (!own[job.id] || own[job.id].includes(file) || tried.has(file)) continue;
        // One try until the app is opened again, so a full device does not load the same song over and over.
        tried.add(file);
        changed = true;
        const before = isOnDevice(file);
        if (before) known[job.id] = (known[job.id] ?? 0) + 1;
        if (before || await saveToDevice(file)) own[job.id]?.push(file);
        else failed.add(file);
        storeOwn();
      }
      // Nothing left to do or to read, so the entry goes by itself.
      if (job.state === "done" && own[job.id] && job.files.every((file) => own[job.id].includes(file))) {
        // A synced device may have saved new songs before this loop gets to them. Then only the server knows.
        const count = isSynced() ? job.existing : known[job.id];
        if (count) tell(describeKnown(job, count));
        delete known[job.id];
        await drop(job);
        changed = true;
      }
    }
    saving = false;
    // Songs that finished in the meantime.
    if (changed) refresh();
  }

  const drop = (job) => request(`/api/downloads/${job.id}`, { method: "DELETE" }).catch(() => {});

  // Returns the reason if the server did not take the link.
  async function add(url, forDevice) {
    let result;
    try {
      const response = await postJson("/api/downloads", { url });
      result = await response.json();
      if (!response.ok) return t(result.error);
    } catch {
      return t("The server cannot be reached. Try again when you are connected.");
    }
    if (forDevice) own[result.id] = [];
    storeOwn();
    // Asked again on purpose, so a song deleted from the device comes back.
    tried.clear();
    failed.clear();
    return "";
  }

  async function retry(job) {
    const error = await add(job.url, Boolean(own[job.id]));
    $("add-error").textContent = error;
    if (!error) await drop(job);
    refresh();
  }

  function render({ enabled, waiting, jobs }) {
    document.body.classList.toggle("no-source", !enabled);
    const focused = document.activeElement?.dataset?.job;
    $("jobs").replaceChildren(...jobs.map((job) => {
      const name = job.title || job.url;
      const text = make("div", "text", name, make("small", "", describe(job, waiting)));
      if (job.state === "running" || isMoving(job)) {
        const bar = document.createElement("progress");
        bar.max = 100;
        if (job.state === "running" && job.step === "load") bar.value = job.percent;
        // The list is drawn anew all the time. This lets the animation go on where it was.
        bar.style.animationDelay = `-${performance.now() % WAIT_MS}ms`;
        bar.setAttribute("aria-label", t("Progress of {name}", { name }));
        text.append(bar);
      }
      const label = ACTIVE.includes(job.state) ? t("Cancel {name}", { name }) : t("Remove {name} from the list", { name });
      const remove = iconButton("close", "", label, async () => {
        await drop(job);
        refresh();
      });
      remove.dataset.job = job.id;
      const again = job.state === "failed" ? [iconButton("refresh", "", t("Load {name} again", { name }), () => retry(job))] : [];
      return make("li", `job ${job.state}`, text, ...again, remove);
    }));
    if (focused) document.querySelector(`[data-job="${focused}"]`)?.focus();
  }

  async function refresh() {
    clearTimeout(timer);
    // An answer that was overtaken does not know the links added since.
    const turn = latest += 1;
    let status;
    try {
      const response = await request("/api/downloads", { signal: AbortSignal.timeout(5000) });
      if (!response.ok) return;
      status = await response.json();
    } catch {
      return;
    }
    if (turn !== latest) return;
    for (const id of Object.keys(own)) if (!status.jobs.some((job) => job.id === id)) delete own[id];
    storeOwn();
    render(status);
    renderSource(status);
    const total = status.jobs.reduce((sum, job) => sum + job.saved, 0);
    if (total > saved) await onSaved();
    saved = total;
    saveOwn(status.jobs);
    clearTimeout(timer);
    const active = status.jobs.some((job) => ACTIVE.includes(job.state)) || status.busy;
    if (!document.hidden && active) timer = setTimeout(refresh, 1000);
  }

  function showAction() {
    const text = $("link").value.trim();
    $("clear-link").hidden = !$("link").value;
    $("load").textContent = !text ? t("Paste") : isLink(text) ? t("Load") : t("Search");
  }

  async function load(url) {
    $("load").disabled = true;
    const error = await add(url, true);
    if (!error) {
      $("link").value = "";
      search.clear();
    }
    $("add-error").textContent = error;
    $("load").disabled = false;
    showAction();
    refresh();
  }

  async function pick(url) {
    const error = await add(url, true);
    $("add-error").textContent = error;
    refresh();
    return !error;
  }

  const search = connectSearch(pick);
  const renderSource = connectSource({ t, postJson, refresh });

  $("link").addEventListener("input", () => {
    $("add-error").textContent = "";
    showAction();
    search.typed($("link").value);
  });
  $("clear-link").addEventListener("click", () => {
    $("link").value = "";
    $("link").dispatchEvent(new Event("input"));
    $("link").focus();
  });
  $("add").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("add-error").textContent = "";
    if (!$("link").value.trim()) {
      try {
        $("link").value = await navigator.clipboard.readText();
      } catch {
        $("add-error").textContent = t("The clipboard is blocked. Paste the link into the field by hand.");
        return;
      }
      showAction();
    }
    const text = $("link").value.trim();
    if (!text) return;
    if (isLink(text)) return load(text);
    // Hides the keyboard, it would cover the songs found.
    $("link").blur();
    search.find(text);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    tried.clear();
    failed.clear();
    refresh();
  });

  return { refresh };
}
