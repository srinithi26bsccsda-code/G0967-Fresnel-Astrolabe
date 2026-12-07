export class FogBand {
  constructor({
    x,
    y,
    width,
    height,
    opacity = 0.2,
    drift = 0,
    refractionAngleOffset = 0,
    angleVariation = 0,
    angleDrift = 0,
    phase = 0
  }) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.opacity = opacity;
    this.drift = drift;
    this.refractionAngleOffset = refractionAngleOffset;
    this.baseRefractionAngleOffset = refractionAngleOffset;
    this.angleVariation = angleVariation;
    this.angleDrift = angleDrift;
    this.phase = phase;
  }
}

export function segmentRectInterval(x1, y1, x2, y2, rect) {
  let enter = 0;
  let exit = 1;
  const axes = [
    [x1, x2 - x1, rect.x, rect.x + rect.width],
    [y1, y2 - y1, rect.y, rect.y + rect.height]
  ];

  for (const [origin, delta, min, max] of axes) {
    if (Math.abs(delta) < 1e-8) {
      if (origin < min || origin > max) return null;
      continue;
    }
    let first = (min - origin) / delta;
    let last = (max - origin) / delta;
    if (first > last) [first, last] = [last, first];
    enter = Math.max(enter, first);
    exit = Math.min(exit, last);
    if (enter > exit) return null;
  }
  return { enter, exit };
}

export class DelayedShadow {
  constructor(delay = 3, sampleInterval = 1 / 30) {
    this.delay = delay;
    this.sampleInterval = sampleInterval;
    this.history = [];
  }

  reset(time, x, y) {
    this.history = [{ time, x, y }];
  }

  record(time, x, y) {
    const last = this.history[this.history.length - 1];
    if (last && time - last.time + 1e-9 < this.sampleInterval) return;
    this.history.push({ time, x, y });
    const cutoff = time - this.delay - 0.15;
    while (this.history.length > 2 && this.history[1].time < cutoff) {
      this.history.shift();
    }
  }

  positionAt(time) {
    if (this.history.length === 0 || time < this.history[0].time) return null;
    for (let index = 1; index < this.history.length; index += 1) {
      const after = this.history[index];
      if (after.time >= time) {
        const before = this.history[index - 1];
        const span = after.time - before.time;
        const ratio = span === 0 ? 0 : (time - before.time) / span;
        return {
          x: before.x + (after.x - before.x) * ratio,
          y: before.y + (after.y - before.y) * ratio
        };
      }
    }
    const last = this.history[this.history.length - 1];
    return { x: last.x, y: last.y };
  }

  trailSince(time) {
    return this.history.filter((sample) => sample.time >= time);
  }
}
