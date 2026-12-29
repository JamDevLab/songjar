// Songs on this device, kept in IndexedDB as { id, title, artist, blob, length, cover }.

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("music", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("songs", { keyPath: "id" });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function run(mode, action) {
  const transaction = (await database).transaction("songs", mode);
  const request = action(transaction.objectStore("songs"));
  return new Promise((resolve, reject) => {
    // "complete" and not the request's "success": only then is the song really saved.
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

export const allSongs = () => run("readonly", (songs) => songs.getAll());
export const saveSong = (song) => run("readwrite", (songs) => songs.put(song));
export const deleteSong = (id) => run("readwrite", (songs) => songs.delete(id));
