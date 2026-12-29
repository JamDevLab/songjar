// Holds a deletion back for a few seconds, so nothing has to be restored when it is taken back.
import { $ } from "./view.js";

const WAIT_MS = 8000;

let waiting = null;
let running = Promise.resolve();

// An open dialog blocks everything outside, so the message has to be inside.
function place() {
  ($("edit").open ? $("edit") : document.body).append($("undo"));
}

function take() {
  const taken = waiting;
  clearTimeout(taken?.timer);
  waiting = null;
  $("undo").hidden = true;
  return taken;
}

export const isWaiting = () => waiting !== null;

// Does what still waits, now. Resolves when it is done.
export function finishWaiting() {
  const taken = take();
  if (taken) running = taken.run();
  return running;
}

export function offerUndo(text, run, cancel) {
  waiting = { run, cancel, timer: setTimeout(finishWaiting, WAIT_MS) };
  place();
  $("undo-text").textContent = text;
  $("undo").hidden = false;
}

$("undo-button").addEventListener("click", () => take()?.cancel());
$("edit").addEventListener("close", place);
// iOS may end the app in the background, then the songs would be back.
document.addEventListener("visibilitychange", () => document.hidden && finishWaiting());
