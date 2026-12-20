// Glacier Rescue — course definitions and flight constants.
// One job: the data. Three sorties over the same icefall valley, each with its
// own ring line, supply-drop tents, weather and glacier landing strip.

export const PLANE = {
  name: 'Kestrel ski-plane',
  maxSpeed: 118,        // m/s at full throttle + boost
  cruiseSpeed: 62,
  stallSpeed: 27,
  minSpeed: 14,
  maxPitch: 0.62,       // radians
  maxRoll: 1.05,
  pitchRate: 1.15,      // rad/s toward target
  rollRate: 2.4,
  turnGain: 0.62,       // heading rate per radian of bank, scaled by speed
  gravitySink: 9.5,     // m/s of sink the wing must buy back with speed
  fuelBurn: 0.34,       // %/s at full throttle
  boostBurn: 1.7,
};

export const WORLD = {
  valleyHalfWidth: 520, // flat glacier floor either side of x=0
  ridgeHeight: 980,
  fogNear: 900,
  fogFar: 3400,
  cloudBase: 760,
};

// A ring: centre [x, altitude, z], radius. A tent: [x, z] on the snow — drop a
// pod within dropRadius of it for the rescue bonus. The strip is the glacier
// runway: centre, heading (radians, 0 = north), length and width in metres.
export const COURSES = [
  {
    id: 'dawn',
    name: '1 · Dawn Icefall',
    brief: 'Calm air, wide rings, first light on the seracs.',
    wind: 2, gust: 0.4, fuel: 100, par: 165,
    start: { x: 0, y: 430, z: 1500, heading: 0, speed: 58 },
    rings: [
      [0, 420, 950, 78], [-170, 470, 420, 72], [150, 520, -140, 68],
      [-120, 560, -760, 64], [90, 500, -1380, 60], [0, 380, -1980, 58],
    ],
    tents: [[-150, 300], [130, -880]],
    strip: { x: 0, z: -3450, heading: 0, length: 620, width: 64 },
    sky: { top: '#274b73', mid: '#7fb2d9', low: '#f6c98b', sun: '#ffd9a0', fog: '#c8dcea' },
  },
  {
    id: 'crevasse',
    name: '2 · Crevasse Run',
    brief: 'Crosswind off the west ridge, tighter line, low sun.',
    wind: 7, gust: 1.6, fuel: 92, par: 195,
    start: { x: -260, y: 520, z: 1700, heading: 0.12, speed: 62 },
    rings: [
      [-240, 500, 1080, 64], [210, 440, 520, 58], [-300, 610, -60, 56],
      [260, 560, -680, 52], [-190, 470, -1280, 50], [150, 540, -1860, 48],
      [0, 400, -2380, 46],
    ],
    tents: [[240, 380], [-270, -760], [170, -1980]],
    strip: { x: 60, z: -3950, heading: 0.05, length: 540, width: 56 },
    sky: { top: '#1d3a5f', mid: '#6d9cc4', low: '#f2a56b', sun: '#ffc27d', fog: '#b9cede' },
  },
  {
    id: 'storm',
    name: '3 · Storm Summit',
    brief: 'Gusts, blowing snow, dusk. The climbers cannot wait.',
    wind: 13, gust: 3.4, fuel: 85, par: 225,
    start: { x: 320, y: 640, z: 1900, heading: -0.14, speed: 66 },
    rings: [
      [300, 620, 1250, 56], [-260, 540, 660, 50], [330, 700, 40, 48],
      [-320, 600, -560, 46], [240, 520, -1160, 44], [-180, 640, -1740, 42],
      [120, 540, -2300, 42], [0, 420, -2820, 40],
    ],
    tents: [[-300, 520], [300, -700], [-160, -1860]],
    strip: { x: -40, z: -4400, heading: -0.04, length: 480, width: 50 },
    sky: { top: '#16283f', mid: '#4d6f92', low: '#d98a5e', sun: '#ffab66', fog: '#9db4c6' },
  },
];

export const SCORE = {
  ring: 400,
  ringCentreBonus: 250,  // scaled by how centred the pass was
  podHit: 900,
  podNear: 350,
  landingBase: 1200,
  fuelBonusPerPct: 6,
  hullBonusPerPct: 8,
  timeBonusPerSec: 12,   // under par
};

export const CAMERAS = ['chase', 'cockpit', 'orbit'];
