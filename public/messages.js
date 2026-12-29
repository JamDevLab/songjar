// Messages above the song list and the log in the settings.
import { locale, t } from "./i18n.js";
import { $, make } from "./view.js";

let timer;

// The edit view covers the status line of the main page.
export function tell(text) {
  $("status").textContent = text;
  $("edit-status").textContent = text;
}

// For good news. Problems stay until something else happens.
export function tellBriefly(text) {
  tell(text);
  clearTimeout(timer);
  timer = setTimeout(() => {
    for (const id of ["status", "edit-status"]) if ($(id).textContent === text) $(id).textContent = "";
  }, 10000);
}

export function log(text) {
  const screen = document.hidden ? t("in the background") : t("visible");
  if ($("log").children.length >= 200) $("log").firstChild.remove();
  $("log").append(make("li", "", `${new Date().toLocaleTimeString(locale)} (${screen}) ${text}`));
}
