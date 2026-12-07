import { GameEngine } from "./engine.js";

const canvas = document.querySelector("#game");
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error("The game canvas is missing.");
}

new GameEngine(canvas).start();
