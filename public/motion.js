// Short movements that show where something came from. Without them if the device asks for less motion.
const isReduced = matchMedia("(prefers-reduced-motion: reduce)");

function run(elements, frames, duration) {
  if (isReduced.matches) return [];
  return [...elements].map((element) => element.animate(frames, { duration, easing: "ease-out" }));
}

// 1 comes in from the right, -1 from the left, 0 only fades in.
export function slideIn(elements, direction = 0) {
  run(elements, { transform: [`translateX(${direction * 32}px)`, "none"], opacity: [0, 1] }, 250);
}

export function pop(element) {
  run([element], { transform: ["none", "scale(1.35)", "none"] }, 300);
}

export function shake(element) {
  run([element], { transform: [0, -8, 8, -5, 5, 0].map((x) => `translateX(${x}px)`) }, 350);
}

// A closed dialog is gone at once, so it has to leave before it closes.
export async function closeDown(dialog) {
  await Promise.all(run([dialog], { transform: ["none", "translateY(100%)"] }, 200).map((leaving) => leaving.finished));
  dialog.close();
}
