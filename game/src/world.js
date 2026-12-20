// Glacier Rescue — the valley itself: terrain height, surface colour and the
// scattered set dressing (pines, cabins, tents, flags, clouds). Everything is
// a pure function of position or a seeded scatter, so the world is identical
// on every load and in every screenshot.

import { WORLD } from './config.js';

// Small deterministic PRNG (mulberry32) so scatter never reshuffles.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// The glacier floor sits near y=0 in the middle of the valley and the walls
// climb to ridged peaks on both sides. A medial moraine (grey rubble stripe)
// and blue crevasse bands run down the ice so speed reads against the ground.
export function terrainHeight(x, z) {
  const ax = Math.abs(x);
  const wall = smooth(WORLD.valleyHalfWidth, 2300, ax);
  let h = Math.pow(wall, 1.7) * WORLD.ridgeHeight;
  // Ridge detail: layered sine ridges, stronger high up.
  h += wall * (120 * Math.sin(x * 0.004 + z * 0.0016)
             + 80 * Math.sin(z * 0.006 - x * 0.0022)
             + 46 * Math.sin((x + z) * 0.011));
  // Gentle undulation of the ice itself, plus a shallow meltwater channel.
  h += (1 - wall) * (7 * Math.sin(z * 0.004 + 1.7) + 4 * Math.sin(x * 0.02));
  const channel = Math.exp(-Math.pow((x - 190 * Math.sin(z * 0.0009)) / 55, 2));
  h -= (1 - wall) * channel * 9;
  // The valley closes in a headwall far north and opens south behind the start.
  h += smooth(-4300, -5600, z) * 700;
  h += smooth(3300, 4700, z) * 380;
  return Math.max(h, -3); // the ice never dips far below strip elevation
}

// Flatten the snow where a course's landing strip sits (and a flare apron
// before it), blending back to natural terrain at the edges.
export function stripHeight(course, x, z) {
  const s = course.strip;
  const dx = x - s.x, dz = z - s.z;
  const along = -dz * Math.cos(s.heading) + dx * Math.sin(s.heading);
  const across = dx * Math.cos(s.heading) + dz * Math.sin(s.heading);
  const inLen = smooth(s.length / 2 + 260, s.length / 2 - 40, Math.abs(along));
  const inWid = smooth(s.width * 2.6, s.width * 0.9, Math.abs(across));
  return { blend: inLen * inWid, along, across };
}

export function groundHeight(course, x, z) {
  const natural = terrainHeight(x, z);
  if (!course) return natural;
  const { blend } = stripHeight(course, x, z);
  return natural * (1 - blend) + 2 * blend;
}

// Surface colour by height, slope and the glacier's own markings. Returns an
// [r,g,b] triple; the renderer shades it by sun angle and fog.
export function surfaceColour(course, x, z, h, slope) {
  const ax = Math.abs(x);
  const wall = smooth(WORLD.valleyHalfWidth, 2300, ax);
  let r, g, b;
  if (wall < 0.25) {
    // Glacier ice: pale blue-white, crevasse bands across the flow, grey
    // moraine stripe down the middle, meltwater channel darker blue.
    const band = 0.5 + 0.5 * Math.sin(z * 0.045 + 2.2 * Math.sin(x * 0.008));
    r = 205 - band * 34; g = 228 - band * 30; b = 242 - band * 16;
    const moraine = Math.exp(-Math.pow((x + 60 * Math.sin(z * 0.0011)) / 46, 2));
    r = r * (1 - moraine * 0.45) + 118 * moraine * 0.45;
    g = g * (1 - moraine * 0.45) + 112 * moraine * 0.45;
    b = b * (1 - moraine * 0.45) + 104 * moraine * 0.45;
    const chan = Math.exp(-Math.pow((x - 190 * Math.sin(z * 0.0009)) / 40, 2));
    r -= chan * 90; g -= chan * 52; b -= chan * 6;
  } else if (h < 300 && slope < 0.75) {
    // Forested lower slopes under snow dusting.
    const t = smooth(60, 300, h);
    r = 52 + t * 120; g = 84 + t * 110; b = 58 + t * 130;
  } else if (slope > 1.15) {
    // Bare rock faces.
    r = 96; g = 94; b = 102;
  } else {
    // Snowfields and peaks.
    const t = smooth(300, 900, h);
    r = 196 + t * 52; g = 214 + t * 38; b = 232 + t * 22;
  }
  // Warm dawn light kisses east-facing snow.
  const warm = clamp(0.5 + x / 2600, 0, 1) * 14;
  return [clamp(r + warm, 0, 255), clamp(g + warm * 0.45, 0, 255), clamp(b, 0, 255)];
}

// Seeded set dressing for one course: pines on the lower slopes, two refuge
// cabins with smoke, marker flags along the strip, and the rescue tents.
export function buildScenery(course) {
  const rand = rng(20261220);
  const trees = [];
  for (let i = 0; i < 900; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const x = side * (560 + rand() * 1150);
    const z = 2600 - rand() * 7600;
    const h = terrainHeight(x, z);
    if (h > 60 && h < 380) trees.push({ x, z, h, s: 0.75 + rand() * 0.9, tone: rand() });
  }
  const cabins = [
    { x: -430, z: 1150 }, { x: 455, z: -420 }, { x: -470, z: -2150 },
  ].map((c) => ({ ...c, h: terrainHeight(c.x, c.z) }));
  const flags = [];
  const s = course.strip;
  for (let i = 0; i <= 10; i++) {
    const along = -s.length / 2 + (s.length * i) / 10;
    for (const side of [-1, 1]) {
      const across = side * (s.width / 2 + 9);
      flags.push({
        x: s.x + across * Math.cos(s.heading) + along * Math.sin(s.heading),
        z: s.z - along * Math.cos(s.heading) + across * Math.sin(s.heading),
      });
    }
  }
  const tents = course.tents.map(([x, z]) => ({ x, z, h: groundHeight(course, x, z) }));
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rand() - 0.5) * 5200, y: WORLD.cloudBase + rand() * 420,
      z: 2800 - rand() * 8200, s: 130 + rand() * 260, drift: 1.5 + rand() * 3,
    });
  }
  // Seracs: tilted ice blocks near the icefall, pure decoration and hazard
  // silhouettes against the rings.
  const seracs = [];
  for (let i = 0; i < 70; i++) {
    const x = (rand() - 0.5) * 900, z = 700 - rand() * 2600;
    seracs.push({ x, z, h: groundHeight(course, x, z), s: 8 + rand() * 26, lean: (rand() - 0.5) * 0.7 });
  }
  return { trees, cabins, flags, tents, clouds, seracs };
}
