// Small helpers that build page elements.
// Strings are appended as text, never as HTML: song names must not be able to inject markup.

import { locale, t } from "./i18n.js";

export const $ = (id) => document.getElementById(id);

export const inMegabytes = (bytes) => `${(bytes / 1e6).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;

// Upper case and accents do not matter: "uber" finds "Über".
export const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const countSongs = (count) => count === 1 ? t("1 song") : t("{count} songs", { count });

export function clock(seconds) {
  const whole = Math.floor(seconds || 0);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export function make(tag, className, ...children) {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...children);
  return element;
}

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

export function iconButton(name, className, label, onClick) {
  const button = make("button", `icon ${className}`, icon(name));
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}

const urls = new WeakMap();

// Saved songs carry their cover as a Blob, songs on the server as an address.
export function coverUrl(song) {
  if (!(song.cover instanceof Blob)) return song.cover;
  if (!urls.has(song.cover)) urls.set(song.cover, URL.createObjectURL(song.cover));
  return urls.get(song.cover);
}

// Without a picture the first letter stays visible, in a fixed color per artist.
export function cover(song) {
  const name = song.artist || song.title;
  const element = make("span", "cover", make("span", "letter", [...name][0].toUpperCase()));
  element.style.setProperty("--hue", [...name].reduce((sum, char) => (sum * 31 + char.codePointAt(0)) % 360, 0));
  element.setAttribute("aria-hidden", "true");
  if (song.cover) {
    const image = document.createElement("img");
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => image.remove());
    // A source may name covers on another website, which need not learn this server's address.
    image.referrerPolicy = "no-referrer";
    image.src = coverUrl(song);
    element.append(image);
  }
  return element;
}

export function songInfo(tag, className, song, detail) {
  const picture = cover(song);
  picture.append(make("span", "bars", make("i", ""), make("i", ""), make("i", "")));
  return make(tag, `info ${className}`, picture, make("span", "text", make("span", "title", song.title), make("small", "", detail)));
}

export function fill(list, rows, emptyText) {
  list.replaceChildren(...(rows.length ? rows : [make("li", "empty", emptyText)]));
}
