// Glacier Rescue — flight model, autopilot assist and landing judgement.
// Arcade-honest: throttle buys speed, speed buys lift, bank buys turn, and
// the wing stalls if you ask for climb you have not paid for.

import { PLANE, SCORE } from './config.js';
import { groundHeight } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function newFlight(course) {
  const s = course.start;
  return {
    x: s.x, y: s.y, z: s.z, heading: s.heading, pitch: 0, roll: 0,
    speed: s.speed, throttle: 0.62, boost: false,
    fuel: course.fuel, hull: 100, pods: course.tents.length + 1,
    ringIndex: 0, ringsHit: 0, centreScore: 0, podsHit: 0, podsNear: 0,
    score: 0, time: 0, sink: 0, stalled: false, grounded: false,
    autopilot: false, windX: 0, gustPhase: 0, message: '',
  };
}

// How fast the wing sinks at a given speed before pitch buys it back.
// Fast is efficient, slow is mushy, stalled is a falling leaf.
export function sinkAtSpeed(speed) {
  return clamp(14.5 - speed * 0.17, 1.4, PLANE.gravitySink);
}

// Where the autopilot (and the title-screen demo) wants to go next: the next
// ring, then the glacier strip, flown down a profile rather than at a point.
export function autopilotTarget(course, f) {
  if (f.ringIndex < course.rings.length) {
    const [x, y, z] = course.rings[f.ringIndex];
    return { x, y, z, kind: 'ring' };
  }
  const s = course.strip;
  const dx = f.x - s.x, dz = f.z - s.z;
  const along = -dz * Math.cos(s.heading) + dx * Math.sin(s.heading);
  const remaining = -along; // metres still to fly to the strip centre
  return {
    x: s.x, z: s.z, kind: remaining > 750 ? 'approach' : 'land',
    y: clamp(remaining * 0.13, 0, 220), remaining,
    // Aim at a lookahead point on the strip centreline, not the centre
    // itself, so cross-track error is corrected early and gently.
    across: dx * Math.cos(s.heading) + dz * Math.sin(s.heading),
    stripHeading: s.heading,
  };
}

// One physics step. `input` carries the pilot's wishes in [-1, 1]:
// pitchIn (+ = nose up), rollIn (+ = bank right), throttleIn (+ = more power).
// Returns a list of event strings the caller turns into sound and toasts.
export function stepFlight(course, f, input, dt) {
  const events = [];
  if (f.grounded) return events;
  f.time += dt;
  f.gustPhase += dt;

  // --- autopilot assist: a calm instructor hand on the same controls ---
  let { pitchIn, rollIn, throttleIn } = input;
  if (f.autopilot) {
    const t = autopilotTarget(course, f);
    let wantHeading = Math.atan2(t.x - f.x, -(t.z - f.z));
    if (t.kind !== 'ring') {
      // Centreline tracking: intercept angle from cross-track error, plus a
      // crab angle into the crosswind so the ground track stays on the strip.
      wantHeading = t.stripHeading - Math.atan2(t.across, 330) - f.windX / Math.max(f.speed, 30);
    }
    const headingErr = wrapAngle(wantHeading - f.heading);
    rollIn = clamp(headingErr * 1.5, -0.85, 0.85);
    if (t.kind === 'land' && f.y - groundHeight(course, f.x, f.z) < 34 && Math.abs(headingErr) < 0.5) rollIn *= 0.3; // wings level for touchdown
    // Vertical profile: chase the target altitude with a bounded climb or
    // descent rate, then flare the last metres onto the snow.
    const agl = f.y - groundHeight(course, f.x, f.z);
    let wantClimb = clamp((t.y - f.y) * 0.11, -8, 9);
    if (t.kind !== 'ring') wantClimb = clamp((t.y - f.y) * 0.35, -15, 6);
    if (t.kind === 'land' && agl < 6) wantClimb = clamp(-agl * 0.38, -3.1, -1.7);
    const wantPitch = Math.asin(clamp((wantClimb + sinkAtSpeed(f.speed)) / f.speed, -0.42, 0.42));
    pitchIn = clamp(wantPitch / PLANE.maxPitch + (wantPitch - f.pitch) * 2.6, -1, 1);
    const wantSpeed = t.kind === 'land' ? 44 : t.kind === 'approach' ? 54 : 70;
    throttleIn = clamp((wantSpeed - f.speed) * 0.06, -1, 1);
  }

  // --- controls move the airframe toward the pilot's ask ---
  f.throttle = clamp(f.throttle + throttleIn * dt * 0.55, 0, 1);
  const targetPitch = pitchIn * PLANE.maxPitch;
  const targetRoll = rollIn * PLANE.maxRoll;
  f.pitch += clamp(targetPitch - f.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);
  f.roll += clamp(targetRoll - f.roll, -PLANE.rollRate * dt, PLANE.rollRate * dt);

  // --- energy: engine vs drag vs gravity along the flight path ---
  const boostPower = f.boost && f.fuel > 0 ? 26 : 0;
  const engine = f.throttle * 34 + boostPower;
  const drag = 0.0038 * f.speed * f.speed + Math.abs(f.roll) * 3.2;
  const gravityAlong = -Math.sin(f.pitch) * 21;
  f.speed = clamp(f.speed + (engine - drag + gravityAlong) * dt, PLANE.minSpeed, PLANE.maxSpeed);
  f.stalled = f.speed < PLANE.stallSpeed;
  if (f.stalled) f.pitch -= dt * 0.55; // nose drops, as it should

  // --- bank turns the nose; crosswind and gusts shove the airframe ---
  const turn = Math.sin(f.roll) * PLANE.turnGain * clamp(f.speed / 60, 0.45, 1.5);
  f.heading = wrapAngle(f.heading + turn * dt);
  f.windX = course.wind + Math.sin(f.gustPhase * 0.9) * course.gust * 2.2
          + Math.sin(f.gustPhase * 2.7) * course.gust;

  // --- integrate position; lift from speed fights the sink ---
  const climb = Math.sin(f.pitch) * f.speed - sinkAtSpeed(f.speed);
  f.sink = climb;
  const ground = groundHeight(course, f.x, f.z);
  const agl = f.y - ground;
  // Ground effect: the last metres over snow cushion a gentle arrival.
  const cushion = agl < 10 && climb < 0 ? clamp(agl / 10, 0.72, 1) : 1;
  f.x += (Math.sin(f.heading) * Math.cos(f.pitch) * f.speed + f.windX) * dt;
  f.z += (-Math.cos(f.heading) * Math.cos(f.pitch) * f.speed) * dt;
  f.y += climb * cushion * dt;

  // --- fuel ---
  const burn = PLANE.fuelBurn * (0.25 + f.throttle) + (f.boost ? PLANE.boostBurn : 0);
  f.fuel = clamp(f.fuel - burn * dt, 0, 100);
  if (f.fuel <= 0 && f.throttle > 0) { f.throttle = 0; if (!f.fuelWarned) { f.fuelWarned = true; events.push('fuel-empty'); } }

  // --- rings: pass within the hoop while it is the active one ---
  if (f.ringIndex < course.rings.length) {
    const [rx, ry, rz, rr] = course.rings[f.ringIndex];
    const d = Math.hypot(f.x - rx, f.y - ry, f.z - rz);
    if (d < rr) {
      const centred = 1 - d / rr;
      f.centreScore += Math.round(SCORE.ringCentreBonus * centred);
      f.score += SCORE.ring + Math.round(SCORE.ringCentreBonus * centred);
      f.ringsHit++; f.ringIndex++;
      events.push(centred > 0.72 ? 'ring-centre' : 'ring');
    } else if (f.z < rz - 260 && Math.cos(f.heading) > 0.3) {
      // Sailed well past it: the ring is missed, the sortie goes on.
      f.ringIndex++;
      events.push('ring-missed');
    }
  }

  // --- ground contact: landing, scrape or crash ---
  const newGround = groundHeight(course, f.x, f.z);
  if (f.y <= newGround + 2.2) {
    f.y = newGround + 2.2;
    const verdict = judgeTouchdown(course, f);
    f.grounded = true;
    f.landing = verdict;
    events.push(verdict.kind);
  }
  return events;
}

// Grade a touchdown: on the strip or not, sink rate, speed, alignment, bank.
export function judgeTouchdown(course, f) {
  const s = course.strip;
  const dx = f.x - s.x, dz = f.z - s.z;
  const along = -dz * Math.cos(s.heading) + dx * Math.sin(s.heading);
  const across = dx * Math.cos(s.heading) + dz * Math.sin(s.heading);
  const onStrip = Math.abs(along) < s.length / 2 && Math.abs(across) < s.width / 2;
  const aligned = Math.abs(wrapAngle(f.heading - s.heading)) < 0.32;
  const gentle = f.sink > -4.2, firm = f.sink > -8.5;
  const speedOk = f.speed < 58;
  const wingsLevel = Math.abs(f.roll) < 0.38;
  let kind, grade, points;
  if (onStrip && aligned && gentle && speedOk && wingsLevel) {
    kind = 'landed'; grade = f.sink > -2.2 && f.speed < 46 ? 'S' : 'A';
    points = SCORE.landingBase + (grade === 'S' ? 700 : 350);
  } else if (onStrip && firm && f.speed < 72) {
    kind = 'landed-hard'; grade = 'B'; points = 650;
    f.hull = Math.max(15, f.hull - 22);
  } else if (firm && f.speed < 66 && wingsLevel) {
    kind = 'landed-rough'; grade = 'C'; points = 300;
    f.hull = Math.max(8, f.hull - 38);
  } else {
    kind = 'crashed'; grade = '—'; points = 0;
    f.hull = 0;
  }
  return { kind, grade, points, onStrip, sink: f.sink, speed: f.speed, along, across };
}

// Final sortie score with the bonuses the results screen itemises.
export function finalScore(course, f) {
  const rows = [
    ['Rescue rings', `${f.ringsHit} / ${course.rings.length}`, f.ringsHit * SCORE.ring + f.centreScore],
    ['Supply pods on target', `${f.podsHit} hit · ${f.podsNear} near`,
      f.podsHit * SCORE.podHit + f.podsNear * SCORE.podNear],
  ];
  let total = rows[0][2] + rows[1][2];
  if (f.landing) {
    rows.push([f.landing.onStrip ? 'Glacier strip landing' : 'Off-strip arrival',
      `grade ${f.landing.grade}`, f.landing.points]);
    total += f.landing.points;
  }
  const fuelBonus = Math.round(f.fuel) * SCORE.fuelBonusPerPct;
  const hullBonus = Math.round(f.hull) * SCORE.hullBonusPerPct;
  const timeBonus = Math.max(0, Math.round(course.par - f.time)) * SCORE.timeBonusPerSec;
  rows.push(['Fuel remaining', `${Math.round(f.fuel)}%`, fuelBonus]);
  rows.push(['Airframe intact', `${Math.round(f.hull)}%`, hullBonus]);
  rows.push(['Time vs par', `${Math.round(f.time)}s / ${course.par}s`, timeBonus]);
  total += fuelBonus + hullBonus + timeBonus;
  return { rows, total };
}
