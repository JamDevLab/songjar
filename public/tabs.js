// Switches between the tabs at the bottom. Each one keeps its scroll position.
import { slideIn } from "./motion.js";

const panels = [...document.querySelectorAll("[data-panel]")];
const buttons = [...document.querySelectorAll("[data-tab]")];
const scrolled = {};
let current = "songs";

export function showTab(name) {
  if (name === current) return;
  const place = (tab) => buttons.findIndex((button) => button.dataset.tab === tab);
  const direction = Math.sign(place(name) - place(current));
  scrolled[current] = scrollY;
  current = name;
  for (const panel of panels) panel.hidden = panel.dataset.panel !== name;
  for (const button of buttons) button.setAttribute("aria-current", button.dataset.tab === name ? "page" : "false");
  document.getElementById("song-tools").hidden = name !== "songs";
  document.getElementById("theme").hidden = name !== "settings";
  scrollTo(0, scrolled[name] ?? 0);
  slideIn(panels.filter((panel) => !panel.hidden), direction);
}

for (const button of buttons) button.addEventListener("click", () => showTab(button.dataset.tab));
