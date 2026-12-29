// Asks where songs should be deleted.
import { t } from "./i18n.js";
import { $, countSongs } from "./view.js";

// Resolves to "device", "server", "both" or "" for canceled.
export function askWhere(songs, onDevice, onServer, synced) {
  // Deleted in one place only, a synced song would come back or stay for no reason.
  const onlyBoth = synced && onDevice && onServer > 0;
  const single = songs.length === 1;
  const hint = onServer
    ? [onServer < songs.length && t("On the server: {count} of {total}.", { count: onServer, total: songs.length }),
      t("You can undo this for a few seconds only. After that the file is gone from the server for good.")].filter(Boolean).join(" ")
    : single ? t("The server does not have this song or cannot be reached.") : t("The server does not have these songs or cannot be reached.");
  return ask(single ? t("Delete {title}?", songs[0]) : t("Delete {songs}?", { songs: countSongs(songs.length) }), hint, {
    device: onDevice && !onlyBoth,
    server: onServer > 0 && !onlyBoth,
    both: onDevice && onServer > 0,
  });
}

// "local" is the number of songs the server does not have, or null if that is unknown.
export function askClear(local, synced) {
  const hint = local === null ? t("The server cannot be reached. Songs that are only on this device are gone for good after deleting.")
    : local ? t("Only on this device: {songs}. After deleting, you cannot load them again.", { songs: countSongs(local) })
      : t("The songs stay on the server. You can load them again from there.");
  const stop = synced ? t("This also turns off automatic loading, otherwise the songs would come back.") : "";
  return ask(t("Delete all songs from this device?"), `${hint} ${stop}`, { device: true });
}

function ask(title, hint, places) {
  $("remove-title").textContent = title;
  $("remove-hint").textContent = hint;
  for (const place of ["device", "server", "both"]) $(`remove-${place}`).hidden = !places[place];
  const dialog = $("remove");
  // Escape keeps the previous answer otherwise.
  dialog.returnValue = "";
  dialog.showModal();
  // The event comes late: opened again right away, the dialog would take the previous closing for its answer.
  return new Promise((resolve) => { dialog.onclose = () => dialog.open || resolve(dialog.returnValue); });
}
