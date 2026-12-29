// Favorite songs, kept on this device and shared with others if wanted, and the choice between all songs and favorites.
import { postJson } from "./api.js";
import { t } from "./i18n.js";
import { pop } from "./motion.js";
import { $, iconButton } from "./view.js";

const ids = new Set(JSON.parse(localStorage.getItem("favorites") ?? "[]"));
const isFavorite = (song) => ids.has(song.id);
const isShared = () => localStorage.getItem("sync-favorites") === "on";
// What the server does not know yet, as { song id: is a favorite }. Kept, so changes made offline arrive later.
let changes = JSON.parse(localStorage.getItem("favorite-changes") ?? "{}");
// The server takes 10,000 bytes at once and a name has up to 255.
const BATCH = 30;

function store() {
  localStorage.setItem("favorites", JSON.stringify([...ids]));
  localStorage.setItem("favorite-changes", JSON.stringify(changes));
}

export function connectFavorites({ onToggle, onFilter, onShared, tell }) {
  // What plays on is decided by the tap on a song, not by looking at the other list.
  let playsFavorites = localStorage.getItem("play-favorites") === "on";
  let isFiltered = playsFavorites;
  let playing = null;
  let sharing = false;

  function toggle(song) {
    if (!ids.delete(song.id)) ids.add(song.id);
    if (isShared()) changes[song.id] = ids.has(song.id);
    store();
    showPlaying(playing);
    onToggle();
    share();
  }

  // Sends the changes of this device and takes over the list of the server. Without a connection the next call does it.
  async function share() {
    if (!isShared() || sharing) return;
    sharing = true;
    try {
      do {
        const sent = Object.entries(changes).slice(0, BATCH);
        const response = await postJson("/api/favorites", { changes: Object.fromEntries(sent) });
        const answer = await response.json();
        if (!isShared()) return;
        if (!response.ok) {
          if (response.status !== 401) tell(t(answer.error));
          return;
        }
        // A heart tapped in the meantime is newer than the answer.
        for (const [id, on] of sent) if (changes[id] === on) delete changes[id];
        takeOver(answer);
      } while (Object.keys(changes).length);
    } catch {
      // Not reachable, the app says so already.
    } finally {
      sharing = false;
    }
  }

  function takeOver(shared) {
    const before = [...ids].sort().join("/");
    ids.clear();
    for (const id of shared) ids.add(id);
    for (const [id, on] of Object.entries(changes)) {
      if (on) ids.add(id);
      else ids.delete(id);
    }
    store();
    if ([...ids].sort().join("/") === before) return;
    showPlaying(playing);
    onShared();
  }

  function showPlaying(song) {
    playing = song;
    $("favorite").setAttribute("aria-pressed", song !== null && isFavorite(song));
  }

  function heart(song) {
    const button = iconButton("heart", "heart", t("{title} as favorite", song), () => {
      toggle(song);
      button.setAttribute("aria-pressed", isFavorite(song));
      pop(button.firstChild);
    });
    button.dataset.id = song.id;
    button.setAttribute("aria-pressed", isFavorite(song));
    return button;
  }

  function showFilter(songs) {
    // Without favorites there is nothing to choose, so the list stays as simple as before.
    $("filter").hidden = !isFiltered && !songs.some(isFavorite);
    $("filter").setAttribute("aria-pressed", isFiltered);
  }

  $("sync-favorites").checked = isShared();
  $("sync-favorites").addEventListener("change", () => {
    localStorage.setItem("sync-favorites", $("sync-favorites").checked ? "on" : "off");
    // The favorites of this device join the shared ones, so turning it on loses none.
    changes = isShared() ? Object.fromEntries([...ids].map((id) => [id, true])) : {};
    store();
    share();
  });
  $("filter").addEventListener("click", () => {
    isFiltered = !isFiltered;
    onFilter();
  });
  $("favorite").addEventListener("click", () => {
    toggle(playing);
    pop($("favorite").firstChild);
    for (const button of document.querySelectorAll("#device-songs .heart")) {
      if (button.dataset.id === playing.id) button.setAttribute("aria-pressed", isFavorite(playing));
    }
  });

  return {
    share,
    heart,
    showFilter,
    showPlaying,
    isFiltered: () => isFiltered,
    shown: (song) => !isFiltered || isFavorite(song),
    chooseQueue() {
      playsFavorites = isFiltered;
      localStorage.setItem("play-favorites", playsFavorites ? "on" : "off");
    },
    // The current song stays in, so taking its heart away does not stop it.
    queue: (songs) => playsFavorites && songs.some(isFavorite)
      ? songs.filter((song) => isFavorite(song) || song.id === playing?.id)
      : songs,
  };
}
