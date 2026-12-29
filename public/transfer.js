// Copies songs between the server and this device, one after the other.
import { request } from "./api.js";
import { fetchCover } from "./details.js";
import { t } from "./i18n.js";
import { readLength } from "./length.js";
import { saveSong } from "./store.js";
import { countSongs } from "./view.js";

// A connection cut while the phone was locked may never report an error.
const patience = () => AbortSignal.timeout(300000);

export function connectTransfers({ missingSongs, localSongs, beforeSave, saveUploaded, finishWaiting, render, reloadDevice, reloadServer, showStorage, tell, tellBriefly }) {
  const loading = new Set();
  let isFull = false;
  let upload = "";

  async function download(song) {
    if (loading.has(song.id)) return true;
    await beforeSave(song);
    loading.add(song.id);
    render();
    let ok = false;
    try {
      const response = await request(song.url, { signal: patience() });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      await saveSong({ id: song.id, title: song.title, artist: song.artist, blob, length: await readLength(blob), cover: await fetchCover(song) });
      tellBriefly(t("{title} is saved.", song));
      ok = true;
      isFull = false;
      // Asks the browser not to evict the songs when storage runs low.
      navigator.storage?.persist?.().then(showStorage, () => {});
    } catch (error) {
      isFull = error.name === "QuotaExceededError";
      tell(isFull
        ? t("The storage is full. Delete songs and try again.")
        : t("{title} could not be saved. Keep the app open and try again.", song));
    } finally {
      loading.delete(song.id);
    }
    await reloadDevice();
    return ok;
  }

  async function isReachable() {
    try {
      return (await request("/api/songs", { signal: AbortSignal.timeout(5000) })).ok;
    } catch {
      return false;
    }
  }

  async function saveAll(goOn = () => true, skipped = new Set()) {
    // A second try helps after a cut connection. Then the song is skipped, so it cannot hold up the others.
    const tries = new Map();
    let failed = 0;
    const next = () => missingSongs().find((song) => !skipped.has(song.id) && (tries.get(song.id) ?? 0) < 2);
    // Looks again after every song, some may have come or gone in the meantime.
    for (let song = next(); song && goOn(); song = next()) {
      const count = (tries.get(song.id) ?? 0) + 1;
      tries.set(song.id, count);
      if (await download(song)) continue;
      if (isFull || !await isReachable()) return;
      if (count < 2) continue;
      skipped.add(song.id);
      failed++;
    }
    if (failed) tell(failed === 1
      ? t("1 song could not be saved. You can try again under \"Load\".")
      : t("{count} songs could not be saved. You can try again under \"Load\".", { count: failed }));
  }

  // Returns why the song was refused, or "". Throws when the others would fail as well.
  async function send(song) {
    const response = await request(`/api/songs/${encodeURIComponent(song.id)}`, { method: "PUT", body: song.blob, signal: patience() });
    if (response.ok) return "";
    // A proxy in between answers with a page instead of JSON.
    const answer = await response.json().catch(() => ({}));
    const error = answer.error ? t(answer.error) : t("Error {status}", response);
    if (response.status === 401 || response.status >= 500) throw new Error(error);
    return error;
  }

  // "find" returns the songs as { id, title, blob }.
  async function uploadSongs(find) {
    if (upload) return;
    upload = t("Preparing…");
    render();
    const sent = [];
    const problems = [];
    try {
      await finishWaiting();
      const songs = find();
      for (const [index, song] of songs.entries()) {
        upload = t("Uploading song {number} of {total}. Keep the app open.", { number: index + 1, total: songs.length });
        render();
        const refused = await send(song);
        if (refused) problems.push(`${song.title}: ${refused}`);
        else sent.push(song.id);
      }
    } catch (error) {
      problems.push(error.name === "Error" ? error.message : t("The server cannot be reached."));
    } finally {
      upload = "";
    }
    await reloadServer();
    const isSaved = await saveUploaded(sent);
    const done = sent.length ? t("{songs} uploaded to the server.", { songs: countSongs(sent.length) }) : "";
    const more = problems.length > 1 ? t("{count} songs were not uploaded.", { count: problems.length }) : "";
    if (problems.length) tell([done, more, problems.at(-1)].filter(Boolean).join(" "));
    // Otherwise the status already says why a song is not on this device.
    else if (isSaved) tellBriefly(done);
  }

  const uploadAll = () => uploadSongs(localSongs);
  // The name is the ID of a song. Apple devices split letters like "ü" in two, then it would look like another song.
  const uploadFiles = (files) => uploadSongs(() => files.map((file) => ({ id: file.name.normalize("NFC"), title: file.name, blob: file })));

  return { download, saveAll, uploadAll, uploadFiles, isLoading: (id) => loading.has(id), isBusy: () => loading.size > 0 || upload !== "", uploadText: () => upload };
}
