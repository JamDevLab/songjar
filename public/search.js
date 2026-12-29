// Searches for songs while typing and shows the songs found.
import { request } from "./api.js";
import { t } from "./i18n.js";
import { $, fill, icon, songInfo } from "./view.js";

const PAUSE_MS = 500;

export const isLink = (text) => /:\/\/|^\S+\.[a-z]{2,}\/\S/i.test(text);

export function connectSearch(onPick) {
  let timer;
  let latest = 0;

  function clear() {
    clearTimeout(timer);
    latest += 1;
    $("results").replaceChildren();
  }

  function row(song) {
    const pick = songInfo("button", "", song, [song.artist, song.duration].filter(Boolean).join(" · "));
    pick.type = "button";
    pick.setAttribute("aria-label", t("Load {title} by {artist}", song));
    pick.append(icon("save"));
    // The songs found stay, so several can be loaded one after the other. Really disabled, a button would lose the focus.
    const mark = (picked) => {
      pick.setAttribute("aria-disabled", picked);
      pick.querySelector("use").setAttribute("href", picked ? "#i-check" : "#i-save");
    };
    pick.addEventListener("click", async () => {
      if (pick.getAttribute("aria-disabled") === "true") return;
      mark(true);
      if (!await onPick(song.url)) mark(false);
    });
    const item = document.createElement("li");
    item.append(pick);
    return item;
  }

  async function find(text) {
    clearTimeout(timer);
    // Answers can overtake each other, only the one to the latest question counts.
    const turn = latest += 1;
    $("add-error").textContent = "";
    if (!$("results").children.length) fill($("results"), [], t("Searching…"));
    let error = "";
    let songs = [];
    try {
      const response = await request(`/api/search?q=${encodeURIComponent(text)}`, { signal: AbortSignal.timeout(10000) });
      const answer = await response.json();
      if (response.ok) songs = answer;
      else error = t(answer.error);
    } catch {
      error = t("The server cannot be reached. Try again when you are connected.");
    }
    if (turn !== latest) return;
    $("add-error").textContent = error;
    if (error) clear();
    else fill($("results"), songs.map(row), t("Nothing found."));
  }

  function typed(text) {
    clearTimeout(timer);
    if (isLink(text) || text.trim().length < 3) clear();
    else timer = setTimeout(() => find(text.trim()), PAUSE_MS);
  }

  return { find, typed, clear };
}
