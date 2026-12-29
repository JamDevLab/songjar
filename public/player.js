// Plays the saved songs, in list order or shuffled, and remembers where playback stopped.
import { t } from "./i18n.js";
import { coverUrl } from "./view.js";

const REPEAT = ["all", "one", "off"];

function shuffled(songs) {
  const result = [...songs];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createPlayer(audio, { onChange, onModes, log }) {
  let songs = [];
  // The same songs in the order they play.
  let queue = [];
  let current = null;
  let url = null;
  // What the player shows, a song can get another name while it plays.
  let shown = "";
  let resumeAt = 0;
  let rememberedTime = 0;
  let shuffle = localStorage.getItem("shuffle") === "true";
  let repeat = localStorage.getItem("repeat") ?? "all";

  function resume() {
    audio.play().catch((error) => {
      if (error.name !== "AbortError") log(t("Start failed: {error}", { error: error.name }));
    });
  }

  function remember() {
    // Until the old position is reached, the current one says nothing.
    if (!current || resumeAt) return;
    rememberedTime = audio.currentTime;
    localStorage.setItem("last", JSON.stringify({ id: current.id, time: rememberedTime }));
  }

  // iOS allows the next track on a locked screen only if play() follows "ended" directly.
  // So nothing here may wait: the blobs are already in the queue.
  function load(song, time = 0, direction = 0) {
    const oldUrl = url;
    current = song;
    resumeAt = time;
    url = URL.createObjectURL(song.blob);
    audio.src = url;
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    remember();
    show(direction);
  }

  const nameOf = (song) => JSON.stringify([song.title, song.artist]);

  function show(direction) {
    const song = current;
    shown = nameOf(song);
    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: song.title,
        artist: song.artist,
        // Only one picture: iOS picks the one closest to 512 pixels, so the app icon would win over the cover.
        artwork: [song.cover
          ? { src: coverUrl(song), sizes: "600x600", type: "image/jpeg" }
          : { src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
      });
    }
    onChange(song, direction);
  }

  function arrange() {
    queue = shuffle ? shuffled(songs) : songs;
    // The chosen song comes first, so every other song still follows.
    if (shuffle && current) queue = [current, ...queue.filter((song) => song.id !== current.id)];
  }

  function play(song) {
    load(song);
    arrange();
    resume();
  }

  const position = () => queue.findIndex((song) => song.id === current?.id);

  function step(offset) {
    if (!queue.length) return;
    load(queue[(position() + offset + queue.length) % queue.length], 0, Math.sign(offset));
    resume();
  }

  function stop() {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    if (url) URL.revokeObjectURL(url);
    url = current = null;
    localStorage.removeItem("last");
    onChange(null);
  }

  const next = () => step(1);
  const previous = () => step(current ? -1 : 0);

  function toggle() {
    if (!current) next();
    else if (audio.paused) resume();
    else audio.pause();
  }

  audio.addEventListener("ended", () => {
    if (repeat === "one") resume();
    else if (repeat === "off" && position() === queue.length - 1) load(queue[0]);
    else next();
  });
  audio.addEventListener("loadedmetadata", () => {
    if (!resumeAt) return;
    audio.currentTime = resumeAt;
    resumeAt = 0;
  });
  // iOS may end the app without notice, so the position is also stored while playing.
  audio.addEventListener("timeupdate", () => Math.abs(audio.currentTime - rememberedTime) >= 5 && remember());
  for (const event of ["pause", "seeked"]) audio.addEventListener(event, remember);
  window.addEventListener("pagehide", remember);

  audio.addEventListener("ended", () => log(t("Song ended")));
  audio.addEventListener("playing", () => log(t("Playing: {title}", { title: current?.title })));
  audio.addEventListener("pause", () => log(t("Pause")));
  audio.addEventListener("error", () => current && log(t("Audio error {code}", { code: audio.error?.code })));

  // The lock screen has one pair of buttons: seek handlers would show "10 seconds" instead of next and previous.
  // Set again on every start, because iOS picks the buttons when playback begins.
  function connectLockScreen() {
    if (!("mediaSession" in navigator)) return;
    const actions = {
      play: resume,
      pause: () => audio.pause(),
      nexttrack: () => { log(t("Lock screen: next")); next(); },
      previoustrack: () => { log(t("Lock screen: previous")); previous(); },
      seekforward: null,
      seekbackward: null,
    };
    for (const [action, handler] of Object.entries(actions)) navigator.mediaSession.setActionHandler(action, handler);
  }

  function storeModes() {
    localStorage.setItem("shuffle", shuffle);
    localStorage.setItem("repeat", repeat);
    onModes({ shuffle, repeat });
  }

  connectLockScreen();
  audio.addEventListener("playing", connectLockScreen);
  onModes({ shuffle, repeat });

  return {
    play,
    next,
    previous,
    toggle,
    shuffle() {
      shuffle = !shuffle;
      arrange();
      storeModes();
    },
    repeat() {
      repeat = REPEAT[(REPEAT.indexOf(repeat) + 1) % REPEAT.length];
      storeModes();
    },
    setQueue(list) {
      songs = list;
      if (shuffle) {
        const fresh = new Map(list.map((song) => [song.id, song]));
        const kept = queue.map((song) => fresh.get(song.id)).filter(Boolean);
        kept.forEach((song) => fresh.delete(song.id));
        queue = [...kept, ...shuffled(fresh.values())];
      } else {
        queue = list;
      }
      if (!current) return;
      const song = list.find((saved) => saved.id === current.id);
      if (!song) return stop();
      if (nameOf(song) === shown) return;
      current = song;
      show(0);
    },
    // Loads the last song without starting it: browsers allow sound only after a tap.
    restore() {
      const last = JSON.parse(localStorage.getItem("last") ?? "null");
      const song = songs.find((saved) => saved.id === last?.id);
      if (!song) return;
      load(song, last.time);
      arrange();
    },
  };
}
