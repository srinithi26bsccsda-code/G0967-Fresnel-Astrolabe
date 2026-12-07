export class AstrolabeNode {
  constructor({ x, y, targetBearing, tolerance = 8 }) {
    this.x = x;
    this.y = y;
    this.currentAngle = 0;
    this.targetBearing = targetBearing;
    this.tolerance = tolerance;
    this.lockProgress = 0;
    this.isLocked = false;
    this.stabilizationTime = 0.8;
  }

}
