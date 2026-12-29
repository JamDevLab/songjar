// Reorders a list: hold a song, then drag it. A handle drags at once. Arrow keys do the same without a pointer.
const HOLD_MS = 200;
// Held this long without moving, it is still a slow tap that plays the song.
const TAP_MS = 600;
const EDGE = 120;

export function connectSorting(list, { scroller, isEnabled, onSort }) {
  let press = null;
  let drag = null;
  let droppedAt = -Infinity;

  const ids = () => [...list.children].map((row) => row.dataset.id);

  function moved(order, from, to) {
    order.splice(to, 0, ...order.splice(from, 1));
    return order;
  }

  function release() {
    clearTimeout(press?.timer);
    press = null;
  }

  function start() {
    const rows = [...list.children];
    const boxes = rows.map((row) => ({ top: row.offsetTop, height: row.offsetHeight }));
    const from = rows.indexOf(press.row);
    if (from < 0) return release();
    drag = { rows, boxes, from, to: from, startY: press.y + scroller.scrollTop, y: press.y, moved: false };
    list.classList.add("sorting");
    press.row.classList.add("lifted");
    requestAnimationFrame(follow);
  }

  // The rows only look moved until the drop: Safari ends the touch if its element leaves the page.
  function follow() {
    if (!drag) return;
    if (!drag.moved) return requestAnimationFrame(follow);
    if (drag.y < EDGE) scroller.scrollTop += (drag.y - EDGE) / 8;
    else if (drag.y > innerHeight - EDGE) scroller.scrollTop += (drag.y - innerHeight + EDGE) / 8;

    const { rows, boxes, from } = drag;
    const { top, height } = boxes[from];
    const last = boxes.at(-1);
    const offset = Math.min(Math.max(drag.y + scroller.scrollTop - drag.startY, boxes[0].top - top), last.top + last.height - top - height);
    drag.to = from;
    rows.forEach((row, index) => {
      const middle = boxes[index].top + boxes[index].height / 2;
      let shift = 0;
      if (index === from) shift = offset;
      else if (index < from && top + offset < middle) { shift = height; drag.to -= 1; }
      else if (index > from && top + offset + height > middle) { shift = -height; drag.to += 1; }
      row.style.transform = `translateY(${shift}px)`;
    });
    requestAnimationFrame(follow);
  }

  function finish(keep) {
    const isTap = keep && drag && !drag.moved && performance.now() - press.since < TAP_MS;
    release();
    if (!drag) return;
    const { rows, from, to } = drag;
    drag = null;
    list.classList.remove("sorting");
    if (isTap) {
      rows[from].classList.remove("lifted");
      for (const row of rows) row.style.transform = "";
      // Drawing the list anew right now would take the row away before its click arrives.
      setTimeout(() => onSort(null), 400);
      return;
    }
    droppedAt = performance.now();
    onSort(keep && from !== to ? moved(ids(), from, to) : null);
  }

  list.addEventListener("pointerdown", (event) => {
    const grip = event.target.closest(".play, .handle");
    const row = grip?.closest("li");
    if (!row || drag || !event.isPrimary || event.button !== 0 || !isEnabled()) return;
    release();
    press = { row, id: event.pointerId, x: event.clientX, y: event.clientY, since: performance.now(), timer: 0 };
    if (grip.matches(".handle")) start();
    else press.timer = setTimeout(start, HOLD_MS);
  });
  window.addEventListener("pointermove", (event) => {
    if (drag && event.pointerId === press.id) {
      drag.y = event.clientY;
      if (drag.moved || Math.abs(drag.y - press.y) < 5) return;
      drag.moved = true;
      // Not earlier: with the capture the click of a tap would go to the list instead of the song.
      list.setPointerCapture(press.id);
    } else if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) release();
  });
  window.addEventListener("pointerup", (event) => event.pointerId === press?.id && finish(true));
  window.addEventListener("pointercancel", (event) => event.pointerId === press?.id && finish(false));

  // Without this the page would scroll instead of the row moving.
  list.addEventListener("touchmove", (event) => drag && event.preventDefault(), { passive: false });
  list.addEventListener("contextmenu", (event) => press && event.preventDefault());
  list.addEventListener("dragstart", (event) => event.preventDefault());
  // Letting go must not start the song under the finger. A new touch counts again.
  window.addEventListener("pointerdown", () => { droppedAt = -Infinity; }, true);
  window.addEventListener("click", (event) => {
    if (performance.now() - droppedAt > 400) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  list.addEventListener("keydown", (event) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const grip = event.target.closest(".play, .handle");
    const row = grip?.closest("li");
    if (!step || !(event.altKey || grip?.matches(".handle")) || !row || drag || !isEnabled()) return;
    event.preventDefault();
    const order = ids();
    const from = order.indexOf(row.dataset.id);
    if (!order[from + step]) return;
    onSort(moved(order, from, from + step));
    list.children[from + step].querySelector(".play, .handle").focus();
  });
}
