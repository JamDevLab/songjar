// Keyboard shortcuts for computers. Enter, Tab and Escape in dialogs already work without them.
import { showTab } from "./tabs.js";
import { $ } from "./view.js";

const SEEK_SECONDS = 10;
const ROWS = "#results button, #device-songs .play";

// Rows and fields of the other tabs exist too, but cannot take the focus.
const isVisible = (element) => element.offsetParent !== null;

export function connectKeyboard(audio, player) {
  let byMouse = false;
  let tookSpace = false;

  function moveFocus(target, step) {
    const rows = [...document.querySelectorAll(ROWS)].filter(isVisible);
    const inField = target === $("link") || target === $("search");
    // From a field the first arrow down leads into the list below it.
    const from = inField ? -1 : rows.indexOf(target);
    if ((from < 0 && !inField) || (inField && step < 0)) return false;
    (rows[from + step] ?? (from + step < 0 && [$("link"), $("search")].find(isVisible) || target)).focus();
    return true;
  }

  function seek(seconds) {
    if (!Number.isFinite(audio.duration)) return false;
    audio.currentTime = Math.min(Math.max(audio.currentTime + seconds, 0), audio.duration);
    return true;
  }

  function space(event) {
    // After a click the button keeps the focus, but space should then pause and not press it again.
    const usesSpace = event.target.closest("summary, button");
    if (usesSpace && !(byMouse && usesSpace.matches("button"))) return false;
    tookSpace = true;
    if (!event.repeat) player.toggle();
    return true;
  }

  function handle(event) {
    const { key, target, shiftKey } = event;
    if (key === "ArrowDown") return moveFocus(target, 1);
    if (key === "ArrowUp") return moveFocus(target, -1);
    if (key === "Escape" && (target === $("link") || target.closest("#results"))) {
      $("clear-link").click();
      return true;
    }
    if (target.matches("input:not([type=range])")) return false;
    if (key === "/" && !$("full").open && !$("add").hidden && !document.body.classList.contains("no-source")) {
      showTab("load");
      $("link").focus();
      return true;
    }
    if (key === "ArrowRight") return shiftKey ? player.next() ?? true : seek(SEEK_SECONDS);
    if (key === "ArrowLeft") return shiftKey ? player.previous() ?? true : seek(-SEEK_SECONDS);
    return key === " " && space(event);
  }

  document.addEventListener("pointerdown", () => { byMouse = true; }, true);
  document.addEventListener("keydown", (event) => {
    if (["Tab", "ArrowUp", "ArrowDown"].includes(event.key)) byMouse = false;
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    // Sorting and deleting have their own keys.
    if (document.querySelector("dialog[open]:not(#full)")) return;
    if (handle(event)) event.preventDefault();
  });
  // Firefox presses the focused button when space is released.
  document.addEventListener("keyup", (event) => {
    if (event.key !== " " || !tookSpace) return;
    tookSpace = false;
    event.preventDefault();
  });
}
