import { LEVELS } from "./levels.js";
import { angularDistance, AstrolabeNode } from "./astrolabe.js";
import { DelayedShadow, FogBand, segmentRectInterval } from "./hazards.js";

const WIDTH = 960;
const HEIGHT = 540;
const TAU = Math.PI * 2;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function interpolateColor(start, end, amount) {
  const a = start.match(/[a-f\d]{2}/gi).map((part) => parseInt(part, 16));
  const b = end.match(/[a-f\d]{2}/gi).map((part) => parseInt(part, 16));
  const channels = a.map((channel, index) => Math.round(channel + (b[index] - channel) * amount));
  return `rgb(${channels.join(",")})`;
}

export class GameEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    if (!this.ctx) throw new Error("Canvas 2D rendering is unavailable.");
    this.state = "TITLE";
    this.debug = false;
    this.keys = new Set();
    this.statusElement = document.querySelector("#game-status");
    this.lastAnnouncedState = "";
    this.player = { x: 480, y: 440, speed: 220 };
    this.levelIndex = 0;
    this.dawnProgress = 0;
    this.activeNode = 0;
    this.nodes = [];
    this.fogBands = [];
    this.shadow = new DelayedShadow(3);
    this.shadowPosition = null;
    this.storageEnabled = true;
    this.progress = this.loadProgress();
    this.pointer = { down: false, x: 0, y: 0 };
    this.dragNode = -1;
    this.menuReturnState = "TITLE";
    this.audioContext = null;
    this.audioEnabled = true;
    this.flash = 0;
    this.shadowWarningCooldown = 0;
    this.fogWarningCooldown = 0;
    this.autoPaused = false;
    this.lastTime = 0;
    this.elapsed = 0;
    this.bindInput();
    this.resize();
  }

  start() {
    window.addEventListener("resize", () => this.resize());
    document.addEventListener("visibilitychange", () => this.handleVisibilityChange(document.hidden));
    window.addEventListener("blur", () => this.handleWindowBlur());
    requestAnimationFrame((time) => this.frame(time));
  }

  handleWindowBlur() {
    this.keys.clear();
    this.pointer.down = false;
    this.dragNode = -1;
    this.handleVisibilityChange(true);
  }

  handleVisibilityChange(hidden) {
    if (hidden && this.state === "PLAYING") {
      this.state = "PAUSED";
      this.autoPaused = true;
      this.keys.clear();
    }
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(rect.width * ratio);
    this.canvas.height = Math.round(rect.height * ratio);
    this.ctx.setTransform(this.canvas.width / WIDTH, 0, 0, this.canvas.height / HEIGHT, 0, 0);
  }

  bindInput() {
    window.addEventListener("keydown", (event) => {
      const key = event.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "escape"].includes(key)
        || (key === "tab" && this.state === "PLAYING")) event.preventDefault();
      this.wakeAudio();
      if (key === "~" || key === "`") this.debug = !this.debug;
      if (key === "m") this.toggleAudio();
      this.keys.add(key);
      if ((key === "escape" || key === "p") && this.state === "PLAYING") {
        this.keys.clear();
        this.state = "PAUSED";
        return;
      }
      if ((key === "escape" || key === "p") && this.state === "PAUSED") {
        this.keys.clear();
        this.autoPaused = false;
        this.state = "PLAYING";
        return;
      }
      if (key === "escape" && this.state === "LEVEL_SELECT") {
        this.state = this.menuReturnState;
        this.keys.clear();
        return;
      }
      if (key === "l" && ["TITLE", "PAUSED", "DAWN_TIMEOUT", "SHADOW_HIT", "GAME_COMPLETE"].includes(this.state)) {
        this.openLevelSelect(this.state);
        return;
      }
      if (key === "tab" && this.state === "PLAYING") {
        this.selectNextNode();
        return;
      }
      if (this.state === "LEVEL_SELECT" && /^[1-5]$/.test(key)) {
        this.selectLevel(Number(key) - 1);
        return;
      }
      if (this.state === "TITLE" && (key === "enter" || key === " ")) {
        this.beginLevel(0);
      } else if (this.state === "LEVEL_CLEAR" && key === "enter") {
        this.advanceAfterClear();
      } else if (this.state === "GAME_COMPLETE" && key === "enter") {
        this.beginLevel(0);
      } else if (this.state === "PAUSED" && key === "enter") {
        this.autoPaused = false;
        this.state = "PLAYING";
      } else if (["DAWN_TIMEOUT", "SHADOW_HIT"].includes(this.state) && key === "enter") {
        this.beginLevel();
      } else if (["PAUSED", "DAWN_TIMEOUT", "SHADOW_HIT"].includes(this.state) && key === "r") {
        this.beginLevel();
      }
    });
    window.addEventListener("keyup", (event) => this.keys.delete(event.key.toLowerCase()));
    window.addEventListener("game-control", (event) => {
      const { key, pressed } = event.detail;
      this.setVirtualKey(key, pressed);
    });
    window.addEventListener("game-action", (event) => {
      if (event.detail === "next" && this.state === "PLAYING") this.selectNextNode();
      if (event.detail === "pause") this.togglePause();
    });
    this.canvas.addEventListener("pointerdown", (event) => {
      this.updatePointer(event);
      this.wakeAudio();
      if (this.state !== "PLAYING") {
        this.handleMenuPointer();
        return;
      }
      this.pointer.down = true;
      if (this.state === "PLAYING") {
        const index = this.nodes.findIndex((node) => Math.hypot(this.pointer.x - node.x, this.pointer.y - node.y) < 44);
        if (index >= 0) {
          this.activeNode = index;
          this.dragNode = index;
          this.setNodeAngleFromPointer(this.nodes[index]);
        }
      }
    });
    this.canvas.addEventListener("pointermove", (event) => {
      this.updatePointer(event);
      if (this.pointer.down && this.dragNode >= 0) this.setNodeAngleFromPointer(this.nodes[this.dragNode]);
    });
    const releasePointer = () => {
      this.pointer.down = false;
      this.dragNode = -1;
    };
    window.addEventListener("pointerup", releasePointer);
    window.addEventListener("pointercancel", releasePointer);
  }

  updatePointer(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * WIDTH;
    this.pointer.y = ((event.clientY - rect.top) / rect.height) * HEIGHT;
  }

  setNodeAngleFromPointer(node) {
    const angle = Math.atan2(this.pointer.y - node.y, this.pointer.x - node.x) * (180 / Math.PI) + 90;
    node.currentAngle = (angle + 360) % 360;
  }

  setVirtualKey(key, pressed) {
    if (pressed) this.keys.add(key);
    else this.keys.delete(key);
  }

  togglePause() {
    if (this.state === "PLAYING") {
      this.keys.clear();
      this.state = "PAUSED";
      this.autoPaused = false;
    } else if (this.state === "PAUSED") {
      this.state = "PLAYING";
      this.autoPaused = false;
    }
  }

  beginLevel(index = this.levelIndex) {
    this.levelIndex = clamp(index, 0, LEVELS.length - 1);
    const level = LEVELS[this.levelIndex];
    this.nodes = level.nodes.map((node) => new AstrolabeNode(node));
    this.fogBands = level.fog.map((band) => new FogBand(band));
    this.player = { x: 480, y: 440, speed: 220 };
    this.activeNode = 0;
    this.dawnProgress = 0;
    this.elapsed = 0;
    this.shadow.reset(0, this.player.x, this.player.y);
    this.shadowPosition = null;
    this.shadowWarningCooldown = 0;
    this.fogWarningCooldown = 0;
    this.flash = 0;
    this.keys.clear();
    this.state = "PLAYING";
  }

  loadProgress() {
    const defaults = { unlockedLevel: 0, bestRemaining: Array(LEVELS.length).fill(0) };
    try {
      const saved = localStorage.getItem("fresnel-astrolabe.progress");
      if (!saved) return defaults;
      const parsed = JSON.parse(saved);
      if (!parsed || !Number.isInteger(parsed.unlockedLevel) || !Array.isArray(parsed.bestRemaining)) {
        console.warn("Saved Fresnel Astrolabe progress was invalid; starting fresh.");
        return defaults;
      }
      return {
        unlockedLevel: clamp(parsed.unlockedLevel, 0, LEVELS.length - 1),
        bestRemaining: Array.from({ length: LEVELS.length }, (_, index) => {
          const value = Number(parsed.bestRemaining[index]);
          return Number.isFinite(value) && value > 0 ? value : 0;
        })
      };
    } catch (error) {
      console.error("Could not read Fresnel Astrolabe progress.", error);
      this.storageEnabled = false;
      return defaults;
    }
  }

  saveProgress() {
    if (!this.storageEnabled) return;
    try {
      localStorage.setItem("fresnel-astrolabe.progress", JSON.stringify(this.progress));
    } catch (error) {
      console.error("Could not save Fresnel Astrolabe progress.", error);
      this.storageEnabled = false;
    }
  }

  recordLevelClear() {
    const remaining = Math.max(0, LEVELS[this.levelIndex].timeLimit - this.elapsed);
    this.progress.bestRemaining[this.levelIndex] = Math.max(this.progress.bestRemaining[this.levelIndex], remaining);
    this.progress.unlockedLevel = Math.max(this.progress.unlockedLevel, Math.min(this.levelIndex + 1, LEVELS.length - 1));
    this.saveProgress();
  }

  advanceAfterClear() {
    if (this.levelIndex + 1 < LEVELS.length) this.beginLevel(this.levelIndex + 1);
    else this.state = "GAME_COMPLETE";
  }

  openLevelSelect(returnState) {
    this.menuReturnState = returnState;
    this.keys.clear();
    this.state = "LEVEL_SELECT";
  }

  selectLevel(index) {
    if (index <= this.progress.unlockedLevel && index >= 0 && index < LEVELS.length) {
      this.beginLevel(index);
    }
  }

  selectNextNode() {
    if (this.nodes.length === 0) return;
    this.activeNode = (this.activeNode + 1) % this.nodes.length;
  }

  handleMenuPointer() {
    const { x, y } = this.pointer;
    if (this.state === "TITLE") {
      if (this.hit(x, y, 340, 292, 280, 38)) this.beginLevel(0);
      else if (this.hit(x, y, 340, 340, 280, 32)) this.openLevelSelect("TITLE");
      return;
    }
    if (this.state === "LEVEL_SELECT") {
      if (this.hit(x, y, 290, 174, 380, 216)) {
        this.selectLevel(Math.floor((y - 174) / 44));
      } else if (this.hit(x, y, 390, 404, 180, 30)) {
        this.state = this.menuReturnState;
      }
      return;
    }
    if (this.state === "PAUSED") {
      if (this.hit(x, y, 340, 242, 280, 38)) {
        this.autoPaused = false;
        this.state = "PLAYING";
      }
      else if (this.hit(x, y, 340, 292, 280, 38)) this.beginLevel();
      else if (this.hit(x, y, 340, 342, 280, 38)) this.openLevelSelect("PAUSED");
      return;
    }
    if (this.state === "LEVEL_CLEAR") {
      if (this.hit(x, y, 340, 312, 280, 38)) this.advanceAfterClear();
      else if (this.hit(x, y, 340, 358, 280, 30)) this.openLevelSelect("LEVEL_CLEAR");
      return;
    }
    if (this.state === "GAME_COMPLETE") {
      if (this.hit(x, y, 340, 312, 280, 38)) this.beginLevel(0);
      else if (this.hit(x, y, 340, 358, 280, 30)) this.openLevelSelect("GAME_COMPLETE");
      return;
    }
    if (this.state === "DAWN_TIMEOUT" || this.state === "SHADOW_HIT") {
      if (this.hit(x, y, 340, 312, 280, 38)) this.beginLevel();
      else if (this.hit(x, y, 340, 358, 280, 30)) this.openLevelSelect(this.state);
    }
  }

  hit(x, y, left, top, width, height) {
    return x >= left && x <= left + width && y >= top && y <= top + height;
  }

  wakeAudio() {
    if (!this.audioEnabled) return;
    if (!this.audioContext) {
      const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextConstructor) return;
      this.audioContext = new AudioContextConstructor();
    }
    if (this.audioContext.state === "suspended") {
      this.audioContext.resume().catch((error) => console.warn("Audio could not be resumed.", error));
    }
  }

  playTone(frequency, duration, volume, type = "sine", delay = 0) {
    if (!this.audioEnabled || !this.audioContext) return;
    const now = this.audioContext.currentTime + delay;
    const oscillator = this.audioContext.createOscillator();
    const gain = this.audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.audioContext.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  playLockChime() {
    this.playTone(660, 0.18, 0.035);
    this.playTone(880, 0.3, 0.03, "sine", 0.12);
  }

  toggleAudio() {
    this.audioEnabled = !this.audioEnabled;
    if (this.audioEnabled) this.wakeAudio();
  }

  frame(timestamp) {
    const dt = this.lastTime ? Math.min((timestamp - this.lastTime) / 1000, 0.05) : 0;
    this.lastTime = timestamp;
    this.update(dt);
    this.render();
    requestAnimationFrame((time) => this.frame(time));
  }

  update(dt) {
    if (this.state !== "PLAYING") return;
    this.flash = Math.max(0, this.flash - dt * 1.8);
    this.shadowWarningCooldown = Math.max(0, this.shadowWarningCooldown - dt);
    this.fogWarningCooldown = Math.max(0, this.fogWarningCooldown - dt);
    this.elapsed += dt;
    const level = LEVELS[this.levelIndex];
    this.dawnProgress = clamp(this.elapsed / level.timeLimit, 0, 1);
    for (const band of this.fogBands) {
      band.x += band.drift * dt;
      band.refractionAngleOffset = band.baseRefractionAngleOffset
        + Math.sin(this.elapsed * band.angleDrift + band.phase) * band.angleVariation;
      if (band.x > WIDTH + 20) band.x = -band.width;
      if (band.x + band.width < -20) band.x = WIDTH;
    }

    let dx = 0;
    let dy = 0;
    if (this.keys.has("a") || this.keys.has("arrowleft")) dx -= 1;
    if (this.keys.has("d") || this.keys.has("arrowright")) dx += 1;
    if (this.keys.has("w") || this.keys.has("arrowup")) dy -= 1;
    if (this.keys.has("s") || this.keys.has("arrowdown")) dy += 1;
    const length = Math.hypot(dx, dy) || 1;
    this.player.x = clamp(this.player.x + (dx / length) * this.player.speed * dt, 82, 878);
    this.player.y = clamp(this.player.y + (dy / length) * this.player.speed * dt, 333, 478);

    if (this.keys.has(" ") && !this.spaceWasDown) {
      const closest = this.nodes.reduce((best, node, index) => {
        const distance = Math.hypot(this.player.x - node.x, this.player.y - node.y);
        return distance < best.distance ? { index, distance } : best;
      }, { index: this.activeNode, distance: Infinity });
      if (closest.distance < 120) this.activeNode = closest.index;
    }
    this.spaceWasDown = this.keys.has(" ");

    const activeNode = this.nodes[this.activeNode];
    const nearActiveNode = Math.hypot(this.player.x - activeNode.x, this.player.y - activeNode.y) < 110;
    if (nearActiveNode && this.dragNode < 0 && !activeNode.isLocked) {
      const direction = (this.keys.has("e") ? 1 : 0) - (this.keys.has("q") ? 1 : 0);
      if (direction !== 0) {
        const precision = this.keys.has("shift") ? 22 : 90;
        activeNode.currentAngle = (activeNode.currentAngle + direction * precision * dt + 360) % 360;
      }
    }

    this.shadow.record(this.elapsed, this.player.x, this.player.y);
    this.shadowPosition = this.elapsed >= this.shadow.delay
      ? this.shadow.positionAt(this.elapsed - this.shadow.delay)
      : null;
    if (!this.shadowPosition && this.elapsed >= this.shadow.delay - 0.8 && this.shadowWarningCooldown === 0) {
      this.playTone(118, 0.24, 0.025, "sine");
      this.shadowWarningCooldown = 1.1;
    }
    if (this.shadowPosition) {
      const shadowDistance = Math.hypot(this.player.x - this.shadowPosition.x, this.player.y - this.shadowPosition.y);
      if (shadowDistance < 19) {
        this.playTone(92, 0.55, 0.055, "triangle");
        this.state = "SHADOW_HIT";
        return;
      }
      if (shadowDistance < 105 && this.shadowWarningCooldown === 0) {
        this.playTone(118, 0.24, 0.025, "sine");
        this.shadowWarningCooldown = 1.1;
      }
    }

    if (this.fogBands.length && this.fogWarningCooldown === 0
      && this.traceRay(this.nodes[this.activeNode], this.nodes[this.activeNode].currentAngle).bends.length > 0) {
      this.playTone(190, 0.16, 0.012, "sine");
      this.fogWarningCooldown = 3.5;
    }

    for (const node of this.nodes) {
      if (node.isLocked) continue;
      if (this.angularError(node) <= node.tolerance) {
        node.lockProgress = Math.min(node.lockProgress + dt / node.stabilizationTime, 1);
        if (node.lockProgress >= 1) {
          node.isLocked = true;
          this.flash = 0.85;
          this.playLockChime();
        }
      } else {
        node.lockProgress = Math.max(0, node.lockProgress - dt * 0.75);
      }
    }

    if (this.nodes.every((node) => node.isLocked)) {
      this.state = "LEVEL_CLEAR";
      this.recordLevelClear();
      this.flash = 1;
      this.playTone(1046, 0.5, 0.045);
      return;
    }

    if (this.dawnProgress >= 1) this.state = "DAWN_TIMEOUT";
  }

  render() {
    this.announceState();
    const ctx = this.ctx;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    this.drawBackdrop();
    this.drawLens();
    this.drawFog();
    this.drawChamber();
    this.drawNodes();
    this.drawShadow();
    this.drawPlayer();
    this.drawHud();
    this.drawFlash();
    if (this.state !== "PLAYING") this.drawStateCard();
    if (this.debug) this.drawDebug();
  }

  announceState() {
    if (!this.statusElement || this.lastAnnouncedState === this.state) return;
    const levelName = LEVELS[this.levelIndex]?.name;
    const messages = {
      TITLE: "Fresnel Astrolabe. Press Enter or click to begin.",
      PLAYING: `${levelName} started. Align all bearings before dawn.`,
      LEVEL_CLEAR: `${levelName} complete. Press Enter for the next watch.`,
      DAWN_TIMEOUT: "Dawn has broken. Retry the watch or choose another.",
      SHADOW_HIT: "The trailing shadow caught you. Retry the watch.",
      PAUSED: this.autoPaused ? "Watch paused because the game window lost focus." : "Watch paused.",
      LEVEL_SELECT: "Level select. Choose an unlocked watch.",
      GAME_COMPLETE: "All five watches complete. Press Enter to play again."
    };
    this.statusElement.textContent = messages[this.state] || "Fresnel Astrolabe";
    this.lastAnnouncedState = this.state;
  }

  drawBackdrop() {
    const ctx = this.ctx;
    const dawn = this.dawnProgress;
    const warmup = clamp((dawn - 0.32) / 0.68, 0, 1);
    const sky = ctx.createLinearGradient(0, 0, 0, 330);
    sky.addColorStop(0, interpolateColor("#101c2c", "#c08169", warmup));
    sky.addColorStop(0.58, interpolateColor("#26394a", "#d19a76", warmup));
    sky.addColorStop(1, interpolateColor("#537079", "#7f8a82", warmup));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, 340);
    ctx.fillStyle = "#182c36";
    ctx.fillRect(0, 248, WIDTH, 92);
    ctx.fillStyle = "rgba(224, 192, 139, .25)";
    ctx.fillRect(0, 258, WIDTH, 1);
    for (let i = 0; i < 10; i += 1) {
      const y = 266 + i * 7;
      ctx.strokeStyle = `rgba(208, 190, 156, ${0.08 + i * 0.008})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y + Math.sin(i * 2) * 2);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }
    this.drawStars(dawn);
  }

  drawStars(dawn) {
    const ctx = this.ctx;
    const stars = [[116, 72], [206, 119], [304, 53], [405, 102], [517, 64], [658, 110], [755, 54], [851, 94], [897, 147]];
    stars.forEach(([x, y], index) => {
      const alpha = clamp(1 - dawn * 1.35, 0, 1) * (0.55 + (index % 3) * 0.15);
      ctx.fillStyle = `rgba(245, 225, 180, ${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, index % 4 === 0 ? 2 : 1.3, 0, TAU);
      ctx.fill();
    });
  }

  drawLens() {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(480, 242);
    ctx.scale(1.48, 0.54);
    for (let i = 0; i < 7; i += 1) {
      const radius = 74 + i * 21;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TAU);
      ctx.strokeStyle = i % 2 === 0 ? "rgba(204, 177, 127, .58)" : "rgba(151, 196, 194, .28)";
      ctx.lineWidth = i % 2 === 0 ? 2.2 : 5;
      ctx.stroke();
    }
    for (let i = 0; i < 24; i += 1) {
      const angle = (i / 24) * TAU;
      ctx.strokeStyle = "rgba(201, 168, 111, .36)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * 70, Math.sin(angle) * 70);
      ctx.lineTo(Math.cos(angle) * 208, Math.sin(angle) * 208);
      ctx.stroke();
    }
    ctx.restore();
    const glow = ctx.createRadialGradient(480, 242, 22, 480, 242, 245);
    glow.addColorStop(0, `rgba(218, 198, 155, ${0.08 + this.dawnProgress * 0.2})`);
    glow.addColorStop(1, "rgba(218, 198, 155, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(180, 90, 600, 260);
    ctx.fillStyle = "rgba(10, 17, 22, .62)";
    ctx.fillRect(0, 0, 68, 340);
    ctx.fillRect(892, 0, 68, 340);
    ctx.fillRect(0, 0, WIDTH, 20);
  }

  drawChamber() {
    const ctx = this.ctx;
    const floor = ctx.createLinearGradient(0, 330, 0, 500);
    floor.addColorStop(0, "#38434a");
    floor.addColorStop(1, "#1a252c");
    ctx.fillStyle = floor;
    ctx.fillRect(0, 330, WIDTH, 210);
    ctx.fillStyle = "#b58b51";
    ctx.fillRect(70, 330, 820, 4);
    ctx.fillStyle = "#29343a";
    ctx.fillRect(74, 334, 812, 72);
    ctx.fillStyle = "rgba(202, 168, 112, .42)";
    ctx.fillRect(74, 405, 812, 2);
    for (let x = 98; x < 880; x += 74) {
      ctx.fillStyle = "rgba(4, 10, 14, .2)";
      ctx.fillRect(x, 336, 1, 68);
      ctx.fillStyle = "#8c714b";
      ctx.fillRect(x, 398, 2, 20);
    }
    ctx.fillStyle = "#c29c61";
    ctx.fillRect(70, 416, 820, 3);
    ctx.fillStyle = "rgba(5, 11, 16, .45)";
    ctx.fillRect(0, 502, WIDTH, 38);
    ctx.fillStyle = "#a98657";
    ctx.fillRect(0, 500, WIDTH, 2);
    this.drawText("NORTH CATWALK", 84, 392, 9, "#a9aaa0", "left", "mono");
  }

  drawFog() {
    const ctx = this.ctx;
    for (const band of this.fogBands) {
      ctx.save();
      ctx.globalAlpha = band.opacity;
      const mist = ctx.createLinearGradient(0, band.y, 0, band.y + band.height);
      mist.addColorStop(0, "rgba(184, 209, 201, 0)");
      mist.addColorStop(0.48, "rgba(184, 209, 201, .8)");
      mist.addColorStop(1, "rgba(184, 209, 201, 0)");
      ctx.fillStyle = mist;
      ctx.fillRect(band.x, band.y, band.width, band.height);
      ctx.fillStyle = "rgba(197, 213, 203, .32)";
      for (let puff = 0; puff < 7; puff += 1) {
        const x = band.x + (band.width * puff) / 6;
        ctx.beginPath();
        ctx.ellipse(x, band.y + band.height / 2, band.height * 1.15, band.height * 0.38, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  traceRay(node, bearing) {
    let angle = (bearing - 90) * (Math.PI / 180);
    let x = node.x;
    let y = node.y;
    let remaining = 255;
    const segments = [];
    const bends = [];
    const crossed = new Set();

    while (remaining > 1) {
      const endX = x + Math.cos(angle) * remaining;
      const endY = y + Math.sin(angle) * remaining;
      let nearest = null;
      for (const band of this.fogBands) {
        if (crossed.has(band)) continue;
        const interval = segmentRectInterval(x, y, endX, endY, band);
        if (!interval || interval.exit < 0 || interval.enter > 1) continue;
        const enter = Math.max(interval.enter, 0);
        if (!nearest || enter < nearest.interval.enter) nearest = { band, interval: { enter, exit: Math.min(interval.exit, 1) } };
      }
      if (!nearest) {
        segments.push({ x1: x, y1: y, x2: endX, y2: endY });
        angle = ((angle * 180 / Math.PI + 360) % 360) * (Math.PI / 180);
        break;
      }

      const { band, interval } = nearest;
      const entryDistance = interval.enter * remaining;
      const exitDistance = Math.max(interval.exit, interval.enter) * remaining;
      const entryX = x + Math.cos(angle) * entryDistance;
      const entryY = y + Math.sin(angle) * entryDistance;
      const exitX = x + Math.cos(angle) * exitDistance;
      const exitY = y + Math.sin(angle) * exitDistance;
      segments.push({ x1: x, y1: y, x2: entryX, y2: entryY });
      bends.push({ x: exitX, y: exitY });
      remaining -= exitDistance;
      x = exitX;
      y = exitY;
      angle += band.refractionAngleOffset * (Math.PI / 180);
      crossed.add(band);
    }

    const finalBearing = ((angle * 180 / Math.PI + 90) % 360 + 360) % 360;
    return { segments, bends, finalBearing };
  }

  angularError(node) {
    return angularDistance(this.traceRay(node, node.currentAngle).finalBearing, node.targetBearing);
  }

  drawNodes() {
    const ctx = this.ctx;
    this.nodes.forEach((node, index) => {
      const trace = this.traceRay(node, node.currentAngle);
      const targetAngle = (node.targetBearing - 90) * (Math.PI / 180);
      const starX = node.x + Math.cos(targetAngle) * 244;
      const starY = node.y + Math.sin(targetAngle) * 244;
      const aligned = this.angularError(node) <= node.tolerance;

      ctx.save();
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = aligned ? "rgba(244, 224, 172, .9)" : "rgba(211, 192, 154, .48)";
      ctx.lineWidth = aligned ? 2 : 1;
      for (const segment of trace.segments) {
        ctx.beginPath();
        ctx.moveTo(segment.x1, segment.y1);
        ctx.lineTo(segment.x2, segment.y2);
        ctx.stroke();
      }
      ctx.restore();
      this.drawStarMarker(starX, starY, node.isLocked);
      for (const bend of trace.bends) {
        ctx.fillStyle = "#b5d2cd";
        ctx.beginPath();
        ctx.arc(bend.x, bend.y, 4, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "rgba(204, 227, 213, .6)";
        ctx.beginPath();
        ctx.arc(bend.x, bend.y, 8, 0, TAU);
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(node.x, node.y);
      ctx.fillStyle = "rgba(9, 15, 19, .45)";
      ctx.beginPath();
      ctx.ellipse(0, 10, 38, 13, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = index === this.activeNode ? "#e1bc79" : "#aa8c5c";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 25, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = node.isLocked ? "#b8d5bd" : "#d8c293";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 30, -Math.PI / 2, -Math.PI / 2 + TAU * node.lockProgress);
      ctx.stroke();
      ctx.strokeStyle = "rgba(202, 181, 139, .5)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, TAU);
      ctx.stroke();
      for (let tick = 0; tick < 36; tick += 1) {
        const angle = (tick / 36) * TAU;
        ctx.strokeStyle = tick % 3 === 0 ? "rgba(236, 214, 174, .85)" : "rgba(211, 194, 159, .48)";
        ctx.lineWidth = tick % 3 === 0 ? 1.4 : 0.8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * 33, Math.sin(angle) * 33);
        ctx.lineTo(Math.cos(angle) * (tick % 3 === 0 ? 38 : 36), Math.sin(angle) * (tick % 3 === 0 ? 38 : 36));
        ctx.stroke();
      }
      const pointerAngle = (node.currentAngle - 90) * (Math.PI / 180);
      ctx.strokeStyle = node.isLocked ? "#b8d5bd" : "#e2bd78";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(pointerAngle) * 23, Math.sin(pointerAngle) * 23);
      ctx.stroke();
      ctx.fillStyle = "#d8c293";
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, TAU);
      ctx.fill();
      ctx.restore();
      this.drawText(`ASTROLABE ${String(index + 1).padStart(2, "0")}  ${node.isLocked ? "LOCKED" : `${node.targetBearing}°`}`, node.x, node.y + 51, 9, node.isLocked ? "#b8d5bd" : "#d0c2a5", "center", "mono");
    });
  }

  drawStarMarker(x, y, locked) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = locked ? "#d9e7c7" : "#f0d8a2";
    ctx.shadowColor = locked ? "#d9e7c7" : "#f0d8a2";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(244, 222, 177, .65)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-7, 0); ctx.lineTo(7, 0);
    ctx.moveTo(0, -7); ctx.lineTo(0, 7);
    ctx.stroke();
    ctx.restore();
  }

  drawPlayer() {
    const ctx = this.ctx;
    const { x, y } = this.player;
    ctx.fillStyle = "rgba(0, 0, 0, .35)";
    ctx.beginPath();
    ctx.ellipse(x, y + 9, 15, 5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#c49b62";
    ctx.beginPath();
    ctx.arc(x, y - 10, 6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#d7d0bc";
    ctx.beginPath();
    ctx.moveTo(x, y - 3);
    ctx.lineTo(x + 10, y + 8);
    ctx.lineTo(x - 10, y + 8);
    ctx.closePath();
    ctx.fill();
  }

  drawShadow() {
    if (!this.shadowPosition) return;
    const ctx = this.ctx;
    const trail = this.shadow.trailSince(Math.max(0, this.elapsed - this.shadow.delay));
    for (let index = 1; index < trail.length; index += 1) {
      const previous = trail[index - 1];
      const sample = trail[index];
      ctx.strokeStyle = `rgba(130, 165, 165, ${0.035 + (index / trail.length) * 0.16})`;
      ctx.lineWidth = 2 + (index / trail.length) * 2;
      ctx.beginPath();
      ctx.moveTo(previous.x, previous.y + 3);
      ctx.lineTo(sample.x, sample.y + 3);
      ctx.stroke();
    }

    const { x, y } = this.shadowPosition;
    const distance = Math.hypot(this.player.x - x, this.player.y - y);
    const warning = distance < 105;
    ctx.save();
    ctx.globalAlpha = warning ? 0.72 : 0.48;
    ctx.fillStyle = warning ? "#b36357" : "#10171b";
    ctx.beginPath();
    ctx.arc(x, y - 10, 7, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y - 3);
    ctx.lineTo(x + 12, y + 9);
    ctx.lineTo(x - 12, y + 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = warning ? "rgba(226, 130, 104, .8)" : "rgba(152, 187, 184, .38)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, warning ? 21 : 16, 0, TAU);
    ctx.stroke();
  }

  drawHud() {
    if (this.nodes.length === 0) return;
    const level = LEVELS[this.levelIndex];
    this.drawText(level.name.toUpperCase(), 28, 35, 11, "#d8c69f", "left", "mono");
    this.drawText(level.subtitle, 28, 54, 12, "#9eaaa5", "left");
    this.drawText("DAWN", 932, 33, 9, "#d8c69f", "right", "mono");
    this.ctx.fillStyle = "rgba(4, 10, 14, .58)";
    this.ctx.fillRect(782, 43, 150, 6);
    this.ctx.fillStyle = this.dawnProgress > .75 ? "#d48c70" : "#d0ad6c";
    this.ctx.fillRect(782, 43, 150 * this.dawnProgress, 6);
    const remaining = Math.max(0, Math.ceil(level.timeLimit - this.elapsed));
    this.drawText(`${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`, 932, 60, 10, "#d8c69f", "right", "mono");
    const lockCount = this.nodes.filter((node) => node.isLocked).length;
    this.drawText(`FIX ${lockCount}/${this.nodes.length}`, 28, 73, 9, "#c8c0aa", "left", "mono");
    if (this.state === "PLAYING") {
      const node = this.nodes[this.activeNode];
      const nearby = Math.hypot(this.player.x - node.x, this.player.y - node.y) < 110;
      const shadowNear = this.shadowPosition && Math.hypot(this.player.x - this.shadowPosition.x, this.player.y - this.shadowPosition.y) < 105;
      const shadowApproaching = !this.shadowPosition && this.elapsed >= this.shadow.delay - 0.8;
      if (shadowNear || shadowApproaching) {
        this.drawText(shadowNear ? "SHADOW CLOSE  ·  KEEP MOVING" : "SHADOW APPROACHING  ·  KEEP MOVING", 480, 70, 10, "#e29c82", "center", "mono");
      }
      this.drawText(nearby ? `Q / E ROTATE  ·  TAB NEXT  ·  M SOUND ${this.audioEnabled ? "ON" : "OFF"}` : `TAB NEXT  ·  M SOUND ${this.audioEnabled ? "ON" : "OFF"}  ·  WATCH YOUR TRAIL`, 480, 523, 9, "#adb0a7", "center", "mono");
    }
  }

  drawStateCard() {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(5, 11, 17, .72)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (this.state === "TITLE") {
      this.drawModal(240, 145, 480, 260);
      this.drawText("The night watch begins", 480, 205, 26, "#e5d7b8", "center", "serif");
      this.drawText("Five nights to set the lighthouse lens.", 480, 246, 13, "#aab3ad", "center");
      this.drawButton("BEGIN FIRST WATCH", 340, 292, 280, 38);
      this.drawButton("SELECT A WATCH", 340, 340, 280, 32, true);
      this.drawText("WASD MOVE  ·  Q / E ROTATE  ·  ~ DEBUG", 480, 385, 9, "#87928e", "center", "mono");
    } else if (this.state === "LEVEL_SELECT") {
      this.drawLevelSelect();
    } else if (this.state === "PAUSED") {
      this.drawModal(240, 118, 480, 304);
      this.drawText("Watch paused", 480, 174, 26, "#e5d7b8", "center", "serif");
      this.drawText(LEVELS[this.levelIndex].name, 480, 207, 12, "#aab3ad", "center");
      this.drawButton("RESUME", 340, 242, 280, 38);
      this.drawButton("RETRY THIS WATCH", 340, 292, 280, 38, true);
      this.drawButton("LEVEL SELECT", 340, 342, 280, 38, true);
      this.drawText(this.autoPaused ? "PAUSED WHEN THIS WINDOW LOST FOCUS" : "ESC / P RESUME  ·  R RETRY  ·  L LEVEL SELECT", 480, 396, 9, "#87928e", "center", "mono");
    } else {
      this.drawEndCard();
    }
  }

  drawModal(x, y, width, height) {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(18, 29, 36, .97)";
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = "rgba(203, 169, 112, .7)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
  }

  drawButton(label, x, y, width, height, secondary = false, enabled = true) {
    const ctx = this.ctx;
    ctx.fillStyle = enabled ? secondary ? "rgba(35, 48, 53, .9)" : "rgba(142, 106, 57, .34)" : "rgba(27, 38, 43, .6)";
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = enabled ? secondary ? "rgba(171, 157, 126, .4)" : "rgba(207, 171, 110, .8)" : "rgba(95, 105, 101, .35)";
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    this.drawText(label, x + width / 2, y + height / 2, 10, enabled ? "#e1c58f" : "#7f8882", "center", "mono");
  }

  drawLevelSelect() {
    this.drawModal(220, 70, 520, 400);
    this.drawText("Choose a night watch", 480, 119, 25, "#e5d7b8", "center", "serif");
    this.drawText("COMPLETED WATCHES UNLOCK THE NEXT BEARING", 480, 148, 9, "#9aa7a1", "center", "mono");
    LEVELS.forEach((level, index) => {
      const unlocked = index <= this.progress.unlockedLevel;
      const y = 174 + index * 44;
      this.drawButton("", 290, y, 380, 36, true, unlocked);
      const label = `${String(index + 1).padStart(2, "0")}  ·  ${level.name}`;
      const best = this.progress.bestRemaining[index] > 0
        ? `BEST  ${Math.floor(this.progress.bestRemaining[index] / 60)}:${String(Math.floor(this.progress.bestRemaining[index] % 60)).padStart(2, "0")}`
        : unlocked ? "READY" : "LOCKED";
      this.drawText(label, 308, y + 18, 10, unlocked ? "#ded3bb" : "#737e7b", "left", "mono");
      this.drawText(best, 650, y + 18, 8, unlocked ? "#c6aa76" : "#737e7b", "right", "mono");
    });
    this.drawButton("BACK", 390, 404, 180, 30, true);
    this.drawText("1–5 SELECT  ·  ESC BACK", 480, 447, 9, "#87928e", "center", "mono");
  }

  drawEndCard() {
    this.drawModal(240, 130, 480, 300);
    let title = "The stars are fixed";
    let subtitle = `Watch ${this.levelIndex + 1} secured. The next watch awaits.`;
    let primary = "NEXT WATCH";
    let y = 312;
    if (this.state === "DAWN_TIMEOUT") {
      title = "Dawn has broken";
      subtitle = "The stars faded before the bearings could lock.";
      primary = "RETRY THIS WATCH";
    } else if (this.state === "SHADOW_HIT") {
      title = "The shadow found you";
      subtitle = "Your old trail caught up. Change your route.";
      primary = "RETRY THIS WATCH";
    } else if (this.state === "GAME_COMPLETE") {
      title = "All five watches complete";
      subtitle = "The lighthouse has its final fix. Well kept.";
      primary = "PLAY AGAIN";
    } else if (this.levelIndex === LEVELS.length - 1) {
      title = "The grandmaster fix";
      subtitle = "The final bearings are locked. The lighthouse is saved.";
      primary = "FINISH";
    }
    this.drawText(title, 480, 197, 25, "#e5d7b8", "center", "serif");
    this.drawText(subtitle, 480, 239, 12, "#aab3ad", "center");
    this.drawButton(primary, 340, y, 280, 38);
    this.drawButton("LEVEL SELECT", 340, 358, 280, 30, true);
    this.drawText(this.state === "LEVEL_CLEAR" ? "ENTER CONTINUE" : this.state === "GAME_COMPLETE" ? "ENTER REPLAY" : "ENTER RETRY  ·  L LEVEL SELECT", 480, 407, 9, "#87928e", "center", "mono");
  }

  drawFlash() {
    if (this.flash <= 0) return;
    this.ctx.fillStyle = `rgba(255, 232, 179, ${this.flash * 0.12})`;
    this.ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  drawDebug() {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(4, 9, 13, .86)";
    ctx.fillRect(12, 72, 220, 84);
    this.drawText(`PLAYER ${this.player.x.toFixed(1)}, ${this.player.y.toFixed(1)}`, 22, 92, 10, "#d6d3c5", "left", "mono");
    this.drawText(`ANGLES ${this.nodes.map((node) => node.currentAngle.toFixed(1)).join(" / ")}`, 22, 112, 10, "#d6d3c5", "left", "mono");
    this.drawText(`DAWN ${this.dawnProgress.toFixed(3)}  PATH ${this.shadow.history.length}`, 22, 132, 10, "#d6d3c5", "left", "mono");
  }

  drawText(text, x, y, size, color, align = "left", family = "sans") {
    const families = { mono: '"DM Mono", monospace', serif: '"Playfair Display", Georgia, serif', sans: '"DM Sans", sans-serif' };
    this.ctx.font = `${size}px ${families[family]}`;
    this.ctx.textAlign = align;
    this.ctx.textBaseline = "middle";
    this.ctx.fillStyle = color;
    this.ctx.fillText(text, x, y);
  }
}
