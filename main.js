import { GameEngine } from "./engine.js";

const canvas = document.querySelector("#game");
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error("The game canvas is missing.");
}

new GameEngine(canvas).start();

for (const button of document.querySelectorAll("[data-control]")) {
  const key = button.getAttribute("data-control");
  if (!key) continue;
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    window.dispatchEvent(new CustomEvent("game-control", { detail: { key, pressed: true } }));
  });
  const release = () => window.dispatchEvent(new CustomEvent("game-control", { detail: { key, pressed: false } }));
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
}

for (const button of document.querySelectorAll("[data-action]")) {
  button.addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("game-action", { detail: button.getAttribute("data-action") }));
  });
}
