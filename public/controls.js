// Mini player, full-screen player and progress bar.
import { t } from "./i18n.js";
import { closeDown, slideIn } from "./motion.js";
import { $, clock, cover } from "./view.js";

export function showSong(song, direction) {
  $("mini").hidden = !song;
  if (!song) {
    $("full").close();
    return;
  }
  for (const element of document.querySelectorAll(".now-title")) element.textContent = song.title;
  for (const element of document.querySelectorAll(".now-artist")) element.textContent = song.artist;
  for (const element of document.querySelectorAll(".art")) element.replaceChildren(cover(song));
  slideIn([$("full").querySelector(".backdrop")]);
  slideIn(document.querySelectorAll(".art.big, .track > div, #open > *"), direction);
}

const REPEAT_LABELS = { all: t("Repeat: all songs"), one: t("Repeat: this song"), off: t("Repeat: off") };

export function showModes({ shuffle, repeat }) {
  const shuffleButton = document.querySelector("[data-action=shuffle]");
  shuffleButton.setAttribute("aria-pressed", shuffle);
  shuffleButton.classList.toggle("off", !shuffle);
  const repeatButton = document.querySelector("[data-action=repeat]");
  repeatButton.setAttribute("aria-label", REPEAT_LABELS[repeat]);
  repeatButton.classList.toggle("off", repeat === "off");
  repeatButton.querySelector("use").setAttribute("href", repeat === "one" ? "#i-repeat-one" : "#i-repeat");
}

export function connectControls(audio, player) {
  const seek = $("seek");
  let dragging = false;

  function showTime() {
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.max = duration;
    seek.disabled = !duration;
    if (!dragging) seek.value = audio.currentTime;
    const position = dragging ? seek.value : audio.currentTime;
    seek.setAttribute("aria-valuetext", t("{position} of {duration}", { position: clock(position), duration: clock(duration) }));
    $("elapsed").textContent = clock(position);
    $("duration").textContent = clock(duration);
    seek.style.setProperty("--position", duration ? seek.value / duration : 0);
    $("line").style.setProperty("--position", duration ? position / duration : 0);
  }

  function showState() {
    document.body.classList.toggle("playing", !audio.paused);
    for (const button of document.querySelectorAll("[data-action=toggle]")) {
      button.setAttribute("aria-label", audio.paused ? t("Play") : t("Pause"));
      button.querySelector("use").setAttribute("href", audio.paused ? "#i-play" : "#i-pause");
    }
  }

  for (const event of ["timeupdate", "durationchange", "emptied"]) audio.addEventListener(event, showTime);
  for (const event of ["play", "pause", "emptied"]) audio.addEventListener(event, showState);

  // While the thumb is dragged, playback must not pull it back.
  seek.addEventListener("input", () => { dragging = true; showTime(); });
  seek.addEventListener("change", () => {
    dragging = false;
    audio.currentTime = seek.value;
  });

  for (const button of document.querySelectorAll("[data-action]")) {
    button.addEventListener("click", player[button.dataset.action]);
  }
  $("open").addEventListener("click", () => $("full").showModal());
  $("close").addEventListener("click", () => closeDown($("full")));
}
