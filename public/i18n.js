// Chooses the language and translates the page. The code and the server only know the English texts.
import { GERMAN } from "./de.js";
import * as source from "./source.js";

export const language = localStorage.getItem("language") || (navigator.language.startsWith("de") ? "de" : "en");
// Keeps regional formats such as the British date.
export const locale = navigator.language.startsWith(language) ? navigator.language : language;

const texts = language === "de" ? { ...GERMAN, ...source.GERMAN } : {};

// Texts nobody translated, such as errors from other programs, stay as they are.
export const t = (text, values = {}) => (texts[text] ?? text).replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);

function translatePage() {
  const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (nodes.nextNode()) {
    const node = nodes.currentNode;
    const text = node.data.trim();
    if (text) node.data = node.data.replace(text, () => t(text));
  }
  for (const name of ["aria-label", "placeholder"]) {
    for (const element of document.querySelectorAll(`[${name}]`)) element.setAttribute(name, t(element.getAttribute(name)));
  }
  document.title = t(document.title);
  document.querySelector("[name=apple-mobile-web-app-title]").content = document.title;
  document.querySelector("[rel=manifest]").href = "/manifest.de.webmanifest";
}

source.addToPage();
if (language === "de") translatePage();
// Shows the page, see style.css. Before, it would flash up in English.
document.documentElement.lang = language;
