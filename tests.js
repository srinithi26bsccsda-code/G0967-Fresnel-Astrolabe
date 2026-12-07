import { angularDistance, AstrolabeNode } from "./astrolabe.js";
import { LEVELS } from "./levels.js";
import { DelayedShadow, FogBand, segmentRectInterval } from "./hazards.js";
import { GameEngine } from "./engine.js";

const results = document.querySelector("#results");
const summary = document.querySelector("#summary");
const cases = [];

function test(name, run) {
  cases.push({ name, run });
}

function assert(condition, message = "Assertion failed") {
  if (!condition) throw new Error(message);
}

function close(actual, expected, tolerance = 1e-6) {
  assert(Math.abs(actual - expected) <= tolerance, `Expected ${actual} to be within ${tolerance} of ${expected}`);
}

test("five levels have a playable set of bearings", () => {
  assert(LEVELS.length === 5);
  for (const level of LEVELS) {
    assert(level.nodes.length >= 2);
    assert(level.timeLimit > 0);
    for (const node of level.nodes) {
      assert(node.targetBearing >= 0 && node.targetBearing < 360);
      assert(node.tolerance > 0);
    }
  }
});

test("astrolabe nodes start unlocked with a stabilization window", () => {
  const node = new AstrolabeNode({ x: 1, y: 2, targetBearing: 45 });
  assert(node.currentAngle === 0 && !node.isLocked && node.lockProgress === 0);
  assert(node.stabilizationTime > 0);
});

test("bearing error wraps cleanly across zero degrees", () => {
  assert(angularDistance(359, 1) === 2);
  assert(angularDistance(1, 359) === 2);
  assert(angularDistance(180, 0) === 180);
});

test("delayed shadow interpolates between path samples", () => {
  const shadow = new DelayedShadow(3);
  shadow.reset(0, 0, 0);
  shadow.record(1, 10, 20);
  const middle = shadow.positionAt(0.5);
  close(middle.x, 5);
  close(middle.y, 10);
});

test("shadow history reset drops the previous route", () => {
  const shadow = new DelayedShadow();
  shadow.reset(0, 10, 10);
  shadow.record(1, 20, 20);
  shadow.reset(0, 4, 8);
  assert(shadow.history.length === 1);
  assert(shadow.positionAt(0).x === 4);
});

test("shadow history samples at a bounded cadence", () => {
  const shadow = new DelayedShadow(3);
  shadow.reset(0, 0, 0);
  for (let frame = 1; frame <= 600; frame += 1) {
    const time = frame / 60;
    shadow.record(time, time, time * 2);
  }
  assert(shadow.history.length < 120, `Expected bounded samples, got ${shadow.history.length}`);
  assert(shadow.history.length > 80, `Expected a useful three-second trail, got ${shadow.history.length}`);
  assert(shadow.history[shadow.history.length - 1].time > 9.9);
});

test("fog intersection returns the segment entry and exit", () => {
  const interval = segmentRectInterval(0, 5, 20, 5, { x: 10, y: 2, width: 3, height: 6 });
  close(interval.enter, 0.5);
  close(interval.exit, 0.65);
});

test("parallel segment outside a fog band does not intersect", () => {
  assert(segmentRectInterval(0, 0, 4, 0, { x: 1, y: 1, width: 1, height: 1 }) === null);
});

test("sightline parallel to a fog edge keeps its exact intersection interval", () => {
  const interval = segmentRectInterval(0, 2, 10, 2, { x: 3, y: 2, width: 4, height: 6 });
  close(interval.enter, 0.3);
  close(interval.exit, 0.7);
});

test("fog defaults keep refraction stable", () => {
  const fog = new FogBand({ x: 1, y: 2, width: 3, height: 4 });
  assert(fog.refractionAngleOffset === 0);
  assert(fog.baseRefractionAngleOffset === 0);
  assert(fog.opacity === 0.2);
});

test("clear sightline preserves its bearing", () => {
  const game = new GameEngine(document.createElement("canvas"));
  const trace = game.traceRay({ x: 100, y: 100 }, 0);
  close(trace.finalBearing, 0);
  assert(trace.bends.length === 0);
});

test("fog bends the traced ray by its configured angle", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.fogBands = [new FogBand({ x: 90, y: 50, width: 20, height: 10, refractionAngleOffset: 18 })];
  const trace = game.traceRay({ x: 100, y: 100 }, 0);
  close(trace.finalBearing, 18);
  assert(trace.bends.length === 1);
});

test("bearing locks require the full stabilization hold", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.beginLevel(0);
  for (const node of game.nodes) node.currentAngle = node.targetBearing;
  game.update(0.79);
  assert(game.nodes.every((node) => !node.isLocked));
  game.update(0.02);
  assert(game.state === "LEVEL_CLEAR");
  assert(game.nodes.every((node) => node.isLocked));
});

test("leaving tolerance drains stabilization progress", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.beginLevel(0);
  const [node] = game.nodes;
  node.currentAngle = node.targetBearing;
  game.update(0.4);
  const progress = node.lockProgress;
  node.currentAngle = (node.targetBearing + 30) % 360;
  game.update(0.1);
  assert(node.lockProgress < progress);
});

test("tab selection cycles through the active watch's rings", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.beginLevel(1);
  game.selectNextNode();
  assert(game.activeNode === 1);
  game.selectNextNode();
  assert(game.activeNode === 2);
  game.selectNextNode();
  assert(game.activeNode === 0);
});

test("switching tabs pauses gameplay without auto-resuming", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.beginLevel(0);
  game.handleVisibilityChange(true);
  assert(game.state === "PAUSED" && game.autoPaused);
  game.handleVisibilityChange(false);
  assert(game.state === "PAUSED");
});

test("virtual movement controls press and release cleanly", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.setVirtualKey("w", true);
  assert(game.keys.has("w"));
  game.setVirtualKey("w", false);
  assert(!game.keys.has("w"));
});

test("pause action can pause and resume without moving the clock", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.beginLevel(0);
  const elapsed = game.elapsed;
  game.togglePause();
  assert(game.state === "PAUSED");
  game.update(5);
  assert(game.elapsed === elapsed);
  game.togglePause();
  assert(game.state === "PLAYING");
});

test("procedural audio can be muted and restored", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.toggleAudio();
  assert(!game.audioEnabled);
  game.playTone(440, 0.1, 0.01);
  game.toggleAudio();
  assert(game.audioEnabled);
});

test("clearing a watch saves its best remaining time and unlocks the next", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.progress = { unlockedLevel: 0, bestRemaining: Array(LEVELS.length).fill(0) };
  game.levelIndex = 0;
  game.elapsed = 20;
  let saves = 0;
  game.saveProgress = () => { saves += 1; };
  game.recordLevelClear();
  assert(game.progress.unlockedLevel === 1);
  close(game.progress.bestRemaining[0], LEVELS[0].timeLimit - 20);
  game.elapsed = 25;
  game.recordLevelClear();
  close(game.progress.bestRemaining[0], LEVELS[0].timeLimit - 20);
  assert(saves === 2);
});

test("drifting fog updates position and refraction angle over time", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.beginLevel(2);
  const band = game.fogBands[0];
  const startX = band.x;
  const startAngle = band.refractionAngleOffset;
  game.update(0.5);
  close(band.x, startX + band.drift * 0.5);
  assert(band.refractionAngleOffset !== startAngle);
});

test("drifting fog wraps back into the lighthouse chamber", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.beginLevel(2);
  const band = new FogBand({ x: 950, y: 120, width: 100, height: 20, drift: 100 });
  game.fogBands = [band];
  game.update(0.5);
  assert(band.x === -band.width);
});

test("level select refuses watches that have not been unlocked", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.progress = { unlockedLevel: 0, bestRemaining: Array(LEVELS.length).fill(0) };
  game.state = "LEVEL_SELECT";
  game.selectLevel(4);
  assert(game.state === "LEVEL_SELECT");
  assert(game.levelIndex === 0);
  game.selectLevel(0);
  assert(game.state === "PLAYING");
});

test("the three-second shadow collision ends the watch and retry clears the trail", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.beginLevel(0);
  game.update(3.1);
  assert(game.state === "SHADOW_HIT");
  game.beginLevel(0);
  assert(game.state === "PLAYING");
  assert(game.elapsed === 0);
  assert(game.shadow.history.length === 1);
  assert(game.shadowPosition === null);
});

test("screen reader status announces state transitions once", () => {
  const game = new GameEngine(document.createElement("canvas"));
  const status = { textContent: "" };
  game.statusElement = status;
  game.state = "TITLE";
  game.announceState();
  assert(status.textContent.includes("Press Enter"));
  game.state = "PAUSED";
  game.announceState();
  assert(status.textContent === "Watch paused.");
});

test("cleared watches advance in order and the last clears to completion", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.beginLevel(0);
  game.state = "LEVEL_CLEAR";
  game.advanceAfterClear();
  assert(game.levelIndex === 1 && game.state === "PLAYING");
  game.beginLevel(LEVELS.length - 1);
  game.state = "LEVEL_CLEAR";
  game.advanceAfterClear();
  assert(game.levelIndex === LEVELS.length - 1);
  assert(game.state === "GAME_COMPLETE");
});

test("window blur pauses the watch and releases held controls", () => {
  const game = new GameEngine(document.createElement("canvas"));
  game.beginLevel(0);
  game.setVirtualKey("w", true);
  game.pointer.down = true;
  game.dragNode = 1;
  game.handleWindowBlur();
  assert(game.state === "PAUSED" && game.autoPaused);
  assert(game.keys.size === 0);
  assert(!game.pointer.down && game.dragNode === -1);
});

let failures = 0;
for (const { name, run } of cases) {
  const item = document.createElement("li");
  try {
    run();
    item.className = "pass";
    item.textContent = `PASS  ${name}`;
  } catch (error) {
    failures += 1;
    item.className = "fail";
    item.textContent = `FAIL  ${name}: ${error.message}`;
  }
  results.append(item);
}

summary.textContent = `${cases.length - failures}/${cases.length} tests passed`;
summary.className = failures ? "fail" : "pass";
document.title = failures ? "FAIL — Fresnel Astrolabe tests" : "PASS — Fresnel Astrolabe tests";
