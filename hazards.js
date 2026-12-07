export class FogBand {
  constructor({ x, y, width, height, opacity = 0.2, drift = 0, refractionAngleOffset = 0 }) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.opacity = opacity;
    this.drift = drift;
    this.refractionAngleOffset = refractionAngleOffset;
  }
}
