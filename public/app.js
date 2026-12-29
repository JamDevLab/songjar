// Song lists on this device and on the server.
import { request } from "./api.js";
import { connectControls, showModes, showSong } from "./controls.js";
import { addCovers, addLengths, addNames } from "./details.js";
import { connectDownloads } from "./downloads.js";
import { connectFavorites } from "./favorites.js";
import { connectKeyboard } from "./keyboard.js";
import { locale, t } from "./i18n.js";
import { connectLogin } from "./login.js";
import { log, tell, tellBriefly } from "./messages.js";
import { slideIn } from "./motion.js";
import { createPlayer } from "./player.js";
import { askClear, askWhere } from "./remove.js";
import { connectRename } from "./rename.js";
import { connectSorting } from "./sort.js";
import { allSongs, deleteSong } from "./store.js";
import { connectSwipe, swipeMenu } from "./swipe.js";
import "./tabs.js";
import "./theme.js";
import { connectTransfers } from "./transfer.js";
import { finishWaiting, isWaiting, offerUndo } from "./undo.js";
import { connectUpdates } from "./update.js";
import { $, clock, countSongs, fill, iconButton, inMegabytes, make, plain, songInfo } from "./view.js";

let deviceSongs = [];
let serverSongs = [];
// False while nobody knows what the server has, then no song may be called missing there.
let isServerKnown = false;
let playingId = null;
const picked = new Set();
// Songs that are hidden but not deleted yet, as { ids, where }.
let removal = null;
let syncing = false;
// Songs syncing gave up on. The next start of the app tries them again.
const skipped = new Set();
// Only for this device: every song on the server is saved here by itself.
const isSynced = () => localStorage.getItem("sync") === "on";
const isRemoved = (song, place) => ["both", place].includes(removal?.where) && removal.ids.has(song.id);

const favorites = connectFavorites({
  onToggle() {
    player.setQueue(favorites.queue(deviceSongs));
    // Otherwise only the heart changes. Drawing the list anew would take the focus away.
    if (favorites.isFiltered()) renderDevice();
    else favorites.showFilter(deviceSongs);
  },
  onFilter() {
    renderDevice();
    slideIn([$("device-songs")]);
  },
  onShared() {
    player.setQueue(favorites.queue(deviceSongs));
    renderDevice();
  },
  tell,
});

const player = createPlayer($("audio"), {
  log,
  onModes: showModes,
  onChange(song, direction) {
    playingId = song?.id ?? null;
    showSong(song, direction);
    favorites.showPlaying(song);
    player.setQueue(favorites.queue(deviceSongs));
    markCurrent();
  },
});

const rename = connectRename(async (names) => {
  // Asking the server again would draw the list a second time and take the focus away.
  Object.assign(serverSongs.find((song) => song.id === names.id) ?? {}, names);
  if (await addNames(() => deviceSongs, [names])) await reloadDevice();
});

function markCurrent() {
  for (const play of document.querySelectorAll("#device-songs .play")) {
    play.setAttribute("aria-current", play.dataset.id === playingId);
  }
}

function matches(song) {
  const words = plain($("search").value).split(/\s+/);
  const text = plain(`${song.artist} ${song.title}`);
  return words.every((word) => text.includes(word));
}

function missingSongs() {
  const saved = new Set(deviceSongs.map((song) => song.id));
  return serverSongs.filter((song) => !saved.has(song.id));
}

function localSongs() {
  const known = new Set(serverSongs.map((song) => song.id));
  return isServerKnown ? deviceSongs.filter((song) => !known.has(song.id)) : [];
}

const isSearching = () => $("search").value.trim() !== "";
const isSorting = () => document.querySelector(".sorting") !== null;

// Songs saved after the last sorting are not in the list yet and go to the end.
function inOrder(songs) {
  const order = JSON.parse(localStorage.getItem("order") ?? "[]");
  const place = new Map(order.map((id, index) => [id, index]));
  return songs.toSorted((a, b) => (place.get(a.id) ?? order.length) - (place.get(b.id) ?? order.length));
}

function renderDevice() {
  // Replacing the rows would end the drag. Dropping the row renders again.
  if (isSorting()) return;
  const local = new Set(localSongs());
  fill($("device-songs"), deviceSongs.filter((song) => favorites.shown(song) && matches(song)).map((song) => {
    const play = songInfo("button", "play", song, song.artist);
    if (song.length) play.append(make("span", "length", clock(song.length)));
    if (local.has(song)) play.querySelector("small").append(song.artist ? " · " : "", make("span", "local", t("only on this device")));
    play.type = "button";
    play.dataset.id = song.id;
    play.addEventListener("click", () => {
      favorites.chooseQueue();
      player.play(song);
    });
    const onServer = serverSongs.some((saved) => saved.id === song.id);
    const menu = [];
    // Deleted only here, a synced song would come right back.
    if (!onServer || !isSynced()) menu.push({ name: "phone", text: t("From device"), className: "", onClick: () => removeSongs([song], "device") });
    if (onServer) menu.push({ name: "delete", text: isSynced() ? t("Delete") : t("Also from server"), className: "all", onClick: () => removeSongs([song], "both") });
    const row = make("li", "song", play, favorites.heart(song), swipeMenu(menu));
    row.dataset.id = song.id;
    return row;
  }), isSearching() ? t("No matches.") : favorites.isFiltered() ? t("No favorites yet. Tap the heart next to a song.") : t("No songs yet. You can get some under \"Load\"."));
  markCurrent();
  favorites.showFilter(deviceSongs);

  $("edit-open").hidden = !deviceSongs.length;
  if (!deviceSongs.length) $("edit").close();
  fill($("edit-songs"), deviceSongs.map((song) => {
    const box = make("input", "");
    box.type = "checkbox";
    box.checked = picked.has(song.id);
    box.setAttribute("aria-label", t("Select {title} for deletion", song));
    box.addEventListener("change", () => {
      if (box.checked) picked.add(song.id);
      else picked.delete(song.id);
      showPicked();
    });
    // Inside a label the whole row ticks the box, not only the small square.
    const pick = make("label", "pick", box, songInfo("span", "", song, song.artist));
    const handle = iconButton("handle", "handle", t("Move {title}, use arrow up and down", song), () => {});
    const row = make("li", "song", pick, iconButton("edit", "rename", t("Change title and artist of {title}", song), () => rename(song)), handle);
    row.dataset.id = song.id;
    return row;
  }), "");
  showPicked();
}

const pickedSongs = () => deviceSongs.filter((song) => picked.has(song.id));

function showPicked() {
  const count = pickedSongs().length;
  $("remove-picked").hidden = !count;
  $("remove-picked").textContent = t("Delete {songs}", { songs: countSongs(count) });
}

function setOrder(ids) {
  localStorage.setItem("order", JSON.stringify(ids));
  deviceSongs = inOrder(deviceSongs);
  player.setQueue(favorites.queue(deviceSongs));
  renderDevice();
}

let orderBefore = null;

function sortBy(field) {
  orderBefore = deviceSongs.map((song) => song.id);
  const other = field === "title" ? "artist" : "title";
  setOrder(deviceSongs.toSorted((a, b) => a[field].localeCompare(b[field], locale, { numeric: true })
    || a[other].localeCompare(b[other], locale, { numeric: true })).map((song) => song.id));
  $("sort-undo").hidden = false;
}

function closeUndo() {
  orderBefore = null;
  $("sort-undo").hidden = true;
}

async function showStorage() {
  // Safari and others may refuse to answer, the size is still worth showing.
  const safe = await navigator.storage?.persisted?.().catch(() => false);
  const bytes = deviceSongs.reduce((sum, song) => sum + song.blob.size + (song.cover?.size ?? 0), 0);
  $("storage").hidden = !deviceSongs.length;
  $("storage").textContent = `${countSongs(deviceSongs.length)}, ${inMegabytes(bytes)}. ${safe
    ? t("The browser does not delete them by itself.")
    : t("The browser may delete them when storage runs low.")}`;
}

function render() {
  document.body.classList.toggle("no-songs", !deviceSongs.length);
  renderDevice();
  const missing = missingSongs();
  $("server").hidden = !missing.length;
  $("load-empty").hidden = missing.length > 0;
  $("server-count").hidden = !missing.length;
  $("server-count").textContent = missing.length;
  $("server-count").parentElement.setAttribute("aria-label", missing.length ? t("Load, {songs} on the server", { songs: countSongs(missing.length) }) : t("Load"));
  $("save-all").hidden = missing.length < 2;
  $("save-all").disabled = transfers.isBusy();
  const local = localSongs().length;
  $("clear").hidden = !deviceSongs.length;
  const uploading = transfers.uploadText();
  $("upload").hidden = !uploading && !(isServerKnown && deviceSongs.length);
  $("upload-text").textContent = uploading || (local ? t("{songs} only on this device", { songs: countSongs(local) }) : t("All songs are on the server, too."));
  $("upload-all").hidden = !uploading && !local;
  $("upload-all").disabled = transfers.isBusy();
  $("choose-files").disabled = transfers.isBusy();
  fill($("server-songs"), missing.map((song) => {
    const busy = transfers.isLoading(song.id);
    const detail = busy ? t("Loading… keep the app open") : [song.artist, inMegabytes(song.size)].filter(Boolean).join(" · ");
    const save = iconButton("save", busy ? "save loading" : "save", t("Save {title}", song), () => transfers.download(song));
    save.disabled = busy;
    const remove = iconButton("delete", "", t("Delete {title}", song), () => removeSongs([song]));
    return make("li", "song", songInfo("div", "", song, detail), save, remove);
  }), "");
}

async function reloadDevice() {
  deviceSongs = inOrder((await allSongs()).filter((song) => !isRemoved(song, "device")));
  player.setQueue(favorites.queue(deviceSongs));
  render();
  showStorage();
}

async function reloadServer() {
  try {
    const response = await request("/api/songs", { signal: AbortSignal.timeout(5000) });
    if (!response.ok && response.status !== 401) throw new Error(`HTTP ${response.status}`);
    const songs = response.ok ? await response.json() : [];
    serverSongs = songs.filter((song) => !isRemoved(song, "server"));
    isServerKnown = response.ok;
    $("refresh").hidden = true;
    $("status").textContent = "";
  } catch {
    serverSongs = [];
    isServerKnown = false;
    $("refresh").hidden = false;
    $("status").textContent = t("Server not reachable. Saved songs still play.");
  }
  render();
  if (await addNames(() => deviceSongs, serverSongs)) await reloadDevice();
  if (isServerKnown) favorites.share();
  if (isSynced()) sync();
  if (await addCovers(() => deviceSongs, serverSongs)) await reloadDevice();
}

async function sync() {
  if (syncing) return;
  syncing = true;
  try {
    await transfers.saveAll(isSynced, skipped);
  } finally {
    syncing = false;
  }
}

async function saveToDevice(id) {
  const find = () => serverSongs.find((song) => song.id === id);
  if (!find()) await reloadServer();
  return find() ? transfers.download(find()) : false;
}

// Songs uploaded from this device should play here, too. Stops at the first one that fails, the others most likely would as well.
async function saveUploaded(ids) {
  if (isSynced()) return true;
  for (const id of ids) {
    if (!deviceSongs.some((song) => song.id === id) && !await saveToDevice(id)) return false;
  }
  return true;
}

async function removeFromServer(song) {
  const response = await request(`/api/songs/${encodeURIComponent(song.id)}`, { method: "DELETE", keepalive: true, signal: AbortSignal.timeout(10000) });
  if (!response.ok && response.status !== 404) throw new Error((await response.json()).error);
}

async function removeSongs(songs, chosen) {
  const onServer = new Set(serverSongs.map((song) => song.id));
  const where = chosen ?? await askWhere(
    songs,
    songs.some((song) => deviceSongs.some((saved) => saved.id === song.id)),
    songs.filter((song) => onServer.has(song.id)).length,
    isSynced(),
  );
  if (!where) return;
  await finishWaiting();
  tell("");
  removal = { ids: new Set(songs.map((song) => song.id)), where };
  serverSongs = serverSongs.filter((song) => !isRemoved(song, "server"));
  await reloadDevice();
  const names = { songs: songs.length === 1 ? songs[0].title : countSongs(songs.length) };
  offerUndo(
    { device: t("Deleted from device: {songs}", names), server: t("Deleted from server: {songs}", names), both: t("Deleted: {songs}", names) }[where],
    () => removeNow(songs, where, onServer),
    showAgain,
  );
}

async function clearDevice() {
  if (!await askClear(isServerKnown ? localSongs().length : null, isSynced())) return;
  localStorage.setItem("sync", "off");
  $("sync").checked = false;
  await removeSongs(deviceSongs, "device");
}

async function showAgain() {
  removal = null;
  await reloadDevice();
  await reloadServer();
}

async function removeNow(songs, where, onServer) {
  for (const song of songs) {
    try {
      if (where !== "device" && onServer.has(song.id)) await removeFromServer(song);
    } catch (error) {
      // The next song would most likely fail too. Everything not deleted stays ticked.
      await showAgain();
      return tell(t("{title} is still on the server. {reason}", { title: song.title, reason: error.name === "Error" ? t(error.message) : t("The server cannot be reached.") }));
    }
    if (where !== "server") await deleteSong(song.id);
    picked.delete(song.id);
  }
  removal = null;
  if (where === "device") return;
  tellBriefly(songs.length === 1 ? t("{title} was deleted from the server.", songs[0]) : t("The songs were deleted from the server."));
}

function toggleSearch() {
  const open = $("search").hidden;
  $("search").hidden = !open;
  $("search-toggle").setAttribute("aria-expanded", open);
  if (open) {
    $("search").focus();
  } else {
    $("search").value = "";
    render();
  }
}

const transfers = connectTransfers({
  missingSongs,
  localSongs,
  // Otherwise the waiting deletion would hit the song just saved.
  beforeSave: async (song) => { if (removal?.ids.has(song.id)) await finishWaiting(); },
  saveUploaded,
  finishWaiting,
  render,
  reloadDevice,
  reloadServer,
  showStorage,
  tell,
  tellBriefly,
});
const downloads = connectDownloads({
  onSaved: reloadServer,
  isOnDevice: (id) => deviceSongs.some((song) => song.id === id),
  isSynced,
  saveToDevice,
  tell: tellBriefly,
});
connectControls($("audio"), player);
connectKeyboard($("audio"), player);
connectUpdates({
  button: $("update"),
  log,
  // A paused song comes back after the reload, but a reload in the background would clear the lock screen.
  isBusy: () => !$("audio").paused || (document.hidden && playingId !== null)
    || transfers.isBusy() || isWaiting() || $("edit").open || isSorting() || $("link").value !== "" || $("password").value !== "",
});
const onSort = (ids) => {
  if (!ids) return renderDevice();
  closeUndo();
  setOrder(ids);
};
connectSorting($("device-songs"), {
  scroller: document.scrollingElement,
  // Part of the list says nothing about where the other songs belong.
  isEnabled: () => !isSearching() && !favorites.isFiltered() && deviceSongs.length > 1,
  onSort,
});
connectSwipe($("device-songs"));
connectSorting($("edit-songs"), { scroller: $("edit"), isEnabled: () => deviceSongs.length > 1, onSort });

$("edit-open").addEventListener("click", () => {
  closeUndo();
  picked.clear();
  $("edit-status").textContent = "";
  renderDevice();
  $("edit").showModal();
});
$("remove-picked").addEventListener("click", () => removeSongs(pickedSongs()));
$("edit-close").addEventListener("click", () => $("edit").close());
for (const button of document.querySelectorAll("[data-sort]")) {
  button.addEventListener("click", () => sortBy(button.dataset.sort));
}
$("sort-undo").addEventListener("click", () => { setOrder(orderBefore); closeUndo(); });

connectLogin(async () => {
  await reloadServer();
  downloads.refresh();
});

$("refresh").addEventListener("click", reloadServer);
$("save-all").addEventListener("click", () => transfers.saveAll());
$("upload-all").addEventListener("click", transfers.uploadAll);
$("choose-files").addEventListener("click", () => $("files").click());
$("files").addEventListener("change", () => {
  const files = [...$("files").files];
  // Otherwise choosing the same file again would not count as a change.
  $("files").value = "";
  if (files.length) transfers.uploadFiles(files);
});
$("clear-all").addEventListener("click", clearDevice);
$("sync").checked = isSynced();
$("sync").addEventListener("change", () => {
  localStorage.setItem("sync", $("sync").checked ? "on" : "off");
  render();
  if (isSynced()) sync();
});
$("language").value = localStorage.getItem("language") ?? "";
$("language").addEventListener("change", async () => {
  localStorage.setItem("language", $("language").value);
  await finishWaiting();
  location.reload();
});
$("search-toggle").addEventListener("click", toggleSearch);
$("search").addEventListener("input", render);
document.addEventListener("visibilitychange", () => {
  log(document.hidden ? t("App left or locked") : t("App open again"));
  if (!document.hidden && !transfers.isBusy()) reloadServer();
});

try {
  await reloadDevice();
  player.restore();
} catch (error) {
  $("status").textContent = t("Cannot read the storage of this device: {error}", { error: error.message });
}
await reloadServer();
downloads.refresh();
if (await addLengths(() => deviceSongs)) await reloadDevice();
