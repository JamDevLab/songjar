// Changes title and artist of a song, on the server and so on all devices.
import { postJson } from "./api.js";
import { t } from "./i18n.js";
import { $ } from "./view.js";

export function connectRename(onSaved) {
  let id = null;

  $("rename-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const names = { title: $("rename-title").value.trim(), artist: $("rename-artist").value.trim() };
    const song = id;
    $("rename-error").textContent = "";
    $("rename-save").disabled = true;
    try {
      const response = await postJson("/api/names", { song: { id: song, ...names } });
      // A proxy in between answers with a page instead of JSON.
      const answer = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(answer.error ? t(answer.error) : t("Error {status}", response));
      await onSaved({ id: song, ...names });
      if (id === song) $("rename").close();
    } catch (error) {
      $("rename-error").textContent = error.name === "Error" ? error.message : t("The server cannot be reached. Try again when you are connected.");
    } finally {
      $("rename-save").disabled = false;
    }
  });
  $("rename-cancel").addEventListener("click", () => $("rename").close());
  $("rename").addEventListener("close", () => {
    // The list was drawn anew, so the browser cannot give the focus back by itself.
    document.querySelector(`#edit-songs [data-id="${CSS.escape(id)}"] .rename`)?.focus();
    id = null;
  });

  return (song) => {
    id = song.id;
    $("rename-title").value = song.title;
    $("rename-artist").value = song.artist;
    $("rename-error").textContent = "";
    $("rename").showModal();
  };
}
