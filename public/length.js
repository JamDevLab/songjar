// How long a song is, read from the file itself so songs saved earlier get it, too.
const WAIT_MS = 5000;

// undefined: not known, try again next time.
export async function readLength(blob) {
  const audio = new Audio();
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve) => {
      audio.addEventListener("loadedmetadata", () => resolve(Number.isFinite(audio.duration) ? audio.duration : undefined));
      audio.addEventListener("error", () => resolve(undefined));
      setTimeout(resolve, WAIT_MS);
      audio.preload = "metadata";
      audio.src = url;
      // iOS does not start by itself.
      audio.load();
    });
  } finally {
    audio.removeAttribute("src");
    audio.load();
    URL.revokeObjectURL(url);
  }
}
