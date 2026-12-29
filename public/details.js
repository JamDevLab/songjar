// Adds what saved songs still lack: covers and changed names from the server, lengths from the file.
import { request } from "./api.js";
import { readLength } from "./length.js";
import { saveSong } from "./store.js";

// null: the song has no cover. undefined: not known yet, try again next time.
export async function fetchCover(song) {
  try {
    const response = await request(song.cover);
    if (response.ok) return await shrink(await response.blob());
    return response.status === 404 ? null : undefined;
  } catch {
    return undefined;
  }
}

// Embedded pictures can be several megabytes. The player and the lock screen need 600 pixels.
async function shrink(blob) {
  const image = await createImageBitmap(blob).catch(() => null);
  if (!image) return null;
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 600;
  canvas.getContext("2d").drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 600, 600);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}

// Returns whether something was added. songs() gives the current list, it may change in the meantime.
export async function addCovers(songs, serverSongs) {
  let added = false;
  for (const { id } of songs().filter((song) => song.cover === undefined)) {
    const source = serverSongs.find((song) => song.id === id);
    if (source && await add(songs, id, { cover: await fetchCover(source) })) added = true;
  }
  return added;
}

export async function addLengths(songs) {
  let added = false;
  for (const { id, blob } of songs().filter((song) => !song.length)) {
    if (await add(songs, id, { length: await readLength(blob) })) added = true;
  }
  return added;
}

// Names changed on any device come with the song list of the server.
export async function addNames(songs, serverSongs) {
  const saved = new Map(songs().map((song) => [song.id, song]));
  let added = false;
  for (const { id, title, artist } of serverSongs) {
    const song = saved.get(id);
    if (!song || (song.title === title && song.artist === artist)) continue;
    if (await add(songs, id, { title, artist })) added = true;
  }
  return added;
}

async function add(songs, id, detail) {
  // The song may have been deleted.
  const saved = songs().find((song) => song.id === id);
  if (!saved || Object.values(detail)[0] === undefined) return false;
  // Changed in place as well, so covers and lengths added at the same time do not undo each other.
  await saveSong(Object.assign(saved, detail));
  return true;
}
