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
  },
  {
    name: "Drifting Banks",
    subtitle: "The fog is moving. Keep correcting the bearing.",
    timeLimit: 94,
    nodes: [
      { x: 280, y: 352, targetBearing: 28, tolerance: 7 },
      { x: 480, y: 352, targetBearing: 334, tolerance: 7 },
      { x: 680, y: 352, targetBearing: 34, tolerance: 7 }
    ],
    fog: [
      { x: 115, y: 143, width: 455, height: 30, opacity: 0.23, drift: 12, refractionAngleOffset: 15, angleVariation: 5, angleDrift: 0.34, phase: 0.3 },
      { x: 450, y: 205, width: 390, height: 27, opacity: 0.2, drift: -9, refractionAngleOffset: -19, angleVariation: 6, angleDrift: 0.28, phase: 2.1 }
    ]
  },
  {
    name: "Narrow Struts",
    subtitle: "A tight dawn window. Read the bends and move decisively.",
    timeLimit: 82,
    nodes: [
      { x: 350, y: 352, targetBearing: 21, tolerance: 6 },
      { x: 480, y: 352, targetBearing: 337, tolerance: 6 },
      { x: 610, y: 352, targetBearing: 38, tolerance: 6 }
    ],
    fog: [
      { x: 190, y: 157, width: 390, height: 24, opacity: 0.22, drift: -4, refractionAngleOffset: 18, angleVariation: 2, angleDrift: 0.22, phase: 1.4 },
      { x: 480, y: 211, width: 330, height: 22, opacity: 0.2, drift: 5, refractionAngleOffset: -21, angleVariation: 3, angleDrift: 0.3, phase: 0.7 }
    ]
  },
  {
    name: "Grandmaster Fix",
    subtitle: "Four bearings. Crossing fog. One final dawn fix.",
    timeLimit: 74,
    nodes: [
      { x: 255, y: 352, targetBearing: 24, tolerance: 5 },
      { x: 405, y: 352, targetBearing: 340, tolerance: 5 },
      { x: 555, y: 352, targetBearing: 43, tolerance: 5 },
      { x: 705, y: 352, targetBearing: 330, tolerance: 5 }
    ],
    fog: [
      { x: 135, y: 145, width: 460, height: 28, opacity: 0.24, drift: 11, refractionAngleOffset: 17, angleVariation: 5, angleDrift: 0.42, phase: 0.2 },
      { x: 430, y: 190, width: 420, height: 26, opacity: 0.22, drift: -8, refractionAngleOffset: -20, angleVariation: 6, angleDrift: 0.36, phase: 1.8 },
      { x: 205, y: 235, width: 490, height: 22, opacity: 0.16, drift: 6, refractionAngleOffset: 12, angleVariation: 4, angleDrift: 0.31, phase: 2.7 }
    ]
  }
];
