// Light or dark. Follows the device until the button chooses the other one.
import { $ } from "./view.js";

const device = matchMedia("(prefers-color-scheme: dark)");
const dark = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).find((rule) => rule.media?.mediaText.includes("prefers-color-scheme"));
const [lightBar, darkBar] = document.querySelectorAll("[name=theme-color]");

const isDark = () => (localStorage.getItem("theme") ?? (device.matches ? "dark" : "light")) === "dark";

function show() {
  const on = isDark();
  // Switches the dark colors in style.css on or off, so they exist only once.
  dark.media.mediaText = darkBar.media = on ? "all" : "not all";
  lightBar.media = on ? "not all" : "all";
  document.documentElement.style.colorScheme = on ? "dark" : "light";
  $("theme").setAttribute("aria-pressed", on);
  $("theme").querySelector("use").setAttribute("href", on ? "#i-sun" : "#i-moon");
}

$("theme").addEventListener("click", () => {
  const next = isDark() ? "light" : "dark";
  // The same as the device: follow it again.
  if ((next === "dark") === device.matches) localStorage.removeItem("theme");
  else localStorage.setItem("theme", next);
  show();
});
device.addEventListener("change", show);
show();
