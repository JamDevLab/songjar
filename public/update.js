// Installs new app versions. Reloads by itself only while nothing is going on, otherwise a button waits.

import { t } from "./i18n.js";

export async function connectUpdates({ button, isBusy, log }) {
  if (!("serviceWorker" in navigator)) {
    log(t("No service worker: starting offline needs HTTPS"));
    return;
  }
  let registration;
  try {
    registration = await navigator.serviceWorker.register("/sw.js");
  } catch {
    log(t("No service worker: starting offline needs HTTPS"));
    return;
  }

  function apply() {
    navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
    registration.waiting?.postMessage("activate");
  }

  function offer() {
    // Without a controller this is the first install, so there is nothing to replace.
    if (!registration.waiting || !navigator.serviceWorker.controller) return;
    if (isBusy()) button.hidden = false;
    else apply();
  }

  button.addEventListener("click", apply);
  registration.addEventListener("updatefound", () => {
    const worker = registration.installing;
    worker.addEventListener("statechange", () => worker.state === "installed" && offer());
  });
  // iOS keeps installed apps open for days, so check whenever the app comes back.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    offer();
    registration.update().catch(() => {});
  });
  offer();
}
