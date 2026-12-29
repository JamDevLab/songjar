// Asks for the server's password as soon as a request was refused.
import { postJson } from "./api.js";
import { t } from "./i18n.js";
import { shake } from "./motion.js";
import { $ } from "./view.js";

function showLogin(needed) {
  $("login").hidden = !needed;
  document.body.classList.toggle("locked", needed);
  for (const part of document.querySelectorAll(".needs-login")) part.hidden = needed;
}

function showPassword(shown) {
  $("password").type = shown ? "text" : "password";
  $("show-password").setAttribute("aria-pressed", shown);
  $("show-password").querySelector("use").setAttribute("href", shown ? "#i-eye-off" : "#i-eye");
}

export function connectLogin(onLogin) {
  window.addEventListener("locked", () => showLogin(true));
  $("show-password").addEventListener("click", () => showPassword($("password").type === "password"));
  $("password").addEventListener("input", () => { $("login-error").textContent = ""; });
  $("login").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("login-error").textContent = "";
    $("log-in").disabled = true;
    $("log-in").textContent = t("One moment…");
    try {
      const response = await postJson("/api/login", { password: $("password").value });
      if (response.ok) {
        $("password").value = "";
        showPassword(false);
        showLogin(false);
        await onLogin();
      } else {
        $("login-error").textContent = t((await response.json()).error);
        shake($("login").querySelector(".field"));
        $("password").select();
      }
    } catch {
      $("login-error").textContent = t("The server cannot be reached.");
    } finally {
      $("log-in").disabled = false;
      $("log-in").textContent = t("Log in");
    }
  });
}
