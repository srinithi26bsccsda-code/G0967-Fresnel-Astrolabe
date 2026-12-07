export const LEVELS = [
  {
    name: "First Watch",
    subtitle: "Two bearings. One clear night.",
    timeLimit: 110,
    nodes: [
      { x: 345, y: 352, targetBearing: 32, tolerance: 9 },
      { x: 615, y: 352, targetBearing: 326, tolerance: 9 }
    ],
    fog: []
  },
  {
    name: "Fog Watch",
    subtitle: "Two refractions. Trust the beam, not the dial.",
    timeLimit: 105,
    nodes: [
      { x: 300, y: 352, targetBearing: 26, tolerance: 8 },
      { x: 480, y: 352, targetBearing: 335, tolerance: 8 },
      { x: 660, y: 352, targetBearing: 42, tolerance: 8 }
    ],
    fog: [
      { x: 150, y: 155, width: 420, height: 28, opacity: 0.22, drift: 0, refractionAngleOffset: 18 },
      { x: 505, y: 212, width: 360, height: 25, opacity: 0.2, drift: 0, refractionAngleOffset: -22 }
    ]
  }
];
