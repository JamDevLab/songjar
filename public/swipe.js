// Swiping a song to the left opens its menu, like in the mail app on the iPhone.
import { icon, make } from "./view.js";

const START = 10;
const OPEN = 40;

export function swipeMenu(entries) {
  return make("div", "actions", ...entries.map(({ name, text, className, onClick }) => {
    const button = make("button", className, icon(name), text);
    button.type = "button";
    button.addEventListener("click", onClick);
    return button;
  }));
}

export function connectSwipe(list) {
  let press = null;
  let open = null;
  let swipedAt = -Infinity;

  function show(row, width) {
    row.style.setProperty("--swipe", `${width}px`);
    row.classList.toggle("swiped", width > 0);
  }

  function close() {
    if (open) show(open, 0);
    open = null;
  }

  function finish(event) {
    if (event.pointerId !== press?.id) return;
    const { row, swiping, width, full } = press;
    press = null;
    if (!swiping) return;
    row.classList.remove("swiping");
    swipedAt = performance.now();
    open = event.type === "pointerup" && width > OPEN ? row : null;
    show(row, open ? full : 0);
  }

  window.addEventListener("pointerdown", (event) => {
    if (open && !open.contains(event.target)) {
      // A list drawn anew has closed the menu already, then the tap counts.
      if (open.isConnected) swipedAt = performance.now();
      close();
    }
    const row = event.target.closest(".play") && event.target.closest("li");
    if (!row || !list.contains(row) || !event.isPrimary || event.button !== 0) return;
    const full = row.querySelector(".actions").offsetWidth;
    press = { row, id: event.pointerId, x: event.clientX, y: event.clientY, from: row === open ? full : 0, full, width: 0, swiping: false };
  });
  window.addEventListener("pointermove", (event) => {
    if (event.pointerId !== press?.id) return;
    const x = press.x - event.clientX;
    const y = Math.abs(press.y - event.clientY);
    if (!press.swiping) {
      if (Math.hypot(x, y) <= START) return;
      // Up and down scrolls, and a held song is being sorted.
      if (Math.abs(x) <= y || list.classList.contains("sorting")) {
        press = null;
        return;
      }
      press.swiping = true;
      press.row.classList.add("swiping");
    }
    press.width = Math.min(Math.max(press.from + x, 0), press.full);
    show(press.row, press.width);
  });
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, finish);

  // Otherwise the browser takes a quick swipe for scrolling with momentum, and the next tap only stops that.
  list.addEventListener("touchmove", (event) => press?.swiping && event.cancelable && event.preventDefault(), { passive: false });

  // Neither the end of a swipe nor a tap that closes the menu may start the song.
  list.addEventListener("click", (event) => {
    if (!event.target.closest(".play")) return;
    const justSwiped = performance.now() - swipedAt < 400;
    if (!justSwiped && !open) return;
    event.stopPropagation();
    if (!justSwiped) close();
  }, true);
}
