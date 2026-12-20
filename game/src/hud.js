// Glacier Rescue — heads-up display: compass ribbon, speed and altitude
// tapes, mission bar, fuel/hull gauges, target marker and the valley map.
// Drawn over the 3D view; every number a pilot needs at a glance.

import { groundHeight } from './world.js';
import { autopilotTarget, wrapAngle } from './flight.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function panel(c, x, y, w, h, r = 10) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = 'rgba(7,20,33,0.62)';
  c.fill();
  c.strokeStyle = 'rgba(140,205,240,0.4)';
  c.lineWidth = 1.2;
  c.stroke();
}

function bar(c, x, y, w, frac, colour, label, value) {
  c.fillStyle = 'rgba(255,255,255,0.16)';
  c.beginPath(); c.roundRect(x, y, w, 9, 4); c.fill();
  c.fillStyle = colour;
  c.beginPath(); c.roundRect(x, y, Math.max(4, w * clamp(frac, 0, 1)), 9, 4); c.fill();
  c.fillStyle = '#cfe6f4';
  c.font = '700 11px system-ui, sans-serif';
  c.textAlign = 'left';
  c.fillText(label, x, y - 4);
  c.textAlign = 'right';
  c.fillStyle = '#fff';
  c.fillText(value, x + w, y - 4);
}

export function drawHud(ctx, W, H, state) {
  const { course, f, camera, time, mode } = state;
  const c = ctx;
  const knots = Math.round(f.speed * 1.94);
  const altFt = Math.round(f.y * 3.28);
  const agl = Math.max(0, Math.round((f.y - groundHeight(course, f.x, f.z)) * 3.28));
  const hdg = ((f.heading * 180 / Math.PI) % 360 + 360) % 360;

  // --- compass ribbon across the top ---
  const cw = Math.min(520, W * 0.44), cx = W / 2 - cw / 2;
  panel(c, cx, 14, cw, 40);
  c.save();
  c.beginPath(); c.roundRect(cx + 4, 16, cw - 8, 36, 8); c.clip();
  c.font = '800 15px system-ui, sans-serif';
  c.textAlign = 'center';
  for (let d = -70; d <= 70; d += 5) {
    const deg = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = W / 2 + (wrapAngle((deg - hdg) * Math.PI / 180) * 180 / Math.PI) * (cw / 130);
    if (deg % 45 === 0) {
      const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
      c.fillStyle = deg === 0 ? '#ffb340' : '#eaf4fb';
      c.fillText(label, x, 40);
    } else if (deg % 30 === 0) {
      c.fillStyle = '#9fc6dd';
      c.fillText(String(deg / 10), x, 40);
    } else {
      c.fillStyle = 'rgba(159,198,221,0.6)';
      c.fillRect(x - 1, 36, 2, 8);
    }
  }
  c.restore();
  c.fillStyle = '#ffb340';
  c.beginPath();
  c.moveTo(W / 2 - 8, 14); c.lineTo(W / 2 + 8, 14); c.lineTo(W / 2, 26);
  c.closePath(); c.fill();
  c.font = '800 13px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, 70);

  // --- mission bar, top-left ---
  panel(c, 16, 14, 268, 118);
  c.textAlign = 'left';
  c.fillStyle = '#ffb340';
  c.font = '900 15px system-ui, sans-serif';
  c.fillText(course.name.toUpperCase(), 30, 38);
  c.fillStyle = '#eaf4fb';
  c.font = '700 14px system-ui, sans-serif';
  const target = autopilotTarget(course, f);
  const targetLabel = target.kind === 'ring'
    ? `Ring ${f.ringIndex + 1} of ${course.rings.length}`
    : target.kind === 'approach' ? 'Line up on the strip' : 'Land on the glacier strip';
  const dist = Math.round(Math.hypot(target.x - f.x, target.z - f.z));
  c.fillText(`◎ ${targetLabel} · ${dist} m`, 30, 60);
  c.fillText(`Pods aboard: ${f.pods}   Score: ${f.score}`, 30, 82);
  const mm = String(Math.floor(f.time / 60)).padStart(2, '0');
  const ss = String(Math.floor(f.time % 60)).padStart(2, '0');
  c.fillStyle = f.time > course.par ? '#ff9a7a' : '#9fc6dd';
  c.fillText(`Sortie time ${mm}:${ss} · par ${course.par}s`, 30, 104);
  if (f.autopilot) {
    c.fillStyle = '#3ddc84';
    c.font = '900 13px system-ui, sans-serif';
    c.fillText('AUTOPILOT ASSIST ON — G to take over', 30, 124);
  }

  // --- fuel / hull / throttle, top-right ---
  panel(c, W - 252, 14, 236, 118);
  bar(c, W - 236, 52, 204, f.fuel / 100, f.fuel < 22 ? '#ff5a3c' : '#ffb340', 'FUEL', `${Math.round(f.fuel)}%`);
  bar(c, W - 236, 88, 204, f.hull / 100, f.hull < 40 ? '#ff5a3c' : '#3ddc84', 'HULL', `${Math.round(f.hull)}%`);
  bar(c, W - 236, 124, 204, f.throttle, f.boost ? '#ff5a3c' : '#57b6e8',
      f.boost ? 'THROTTLE · BOOST' : 'THROTTLE', `${Math.round(f.throttle * 100)}%`);

  // --- speed tape (left) and altitude tape (right) ---
  const tape = (x, value, step, label, big, sub, dangerBelow) => {
    const th = Math.min(340, H * 0.46), ty = H / 2 - th / 2;
    panel(c, x, ty, 86, th);
    c.save();
    c.beginPath(); c.roundRect(x + 3, ty + 3, 80, th - 6, 8); c.clip();
    c.font = '700 13px system-ui, sans-serif';
    c.textAlign = 'center';
    const base = Math.round(value / step) * step;
    for (let v = base - step * 6; v <= base + step * 6; v += step) {
      if (v < 0) continue;
      const y = H / 2 - (v - value) * (th / (step * 9));
      c.fillStyle = dangerBelow !== null && v < dangerBelow ? '#ff7a5c' : '#cfe6f4';
      c.fillText(String(v), x + 43, y + 4);
      c.fillRect(x + 8, y - 1, 12, 2);
      c.fillRect(x + 66, y - 1, 12, 2);
    }
    c.restore();
    // Centre readout box.
    c.fillStyle = '#ffb340';
    c.beginPath(); c.roundRect(x + 6, H / 2 - 19, 74, 38, 8); c.fill();
    c.fillStyle = '#14242f';
    c.font = '900 21px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText(big, x + 43, H / 2 + 7);
    c.fillStyle = '#9fc6dd';
    c.font = '800 11px system-ui, sans-serif';
    c.fillText(label, x + 43, ty - 8);
    c.fillText(sub, x + 43, ty + th + 18);
  };
  tape(16, knots, 20, 'SPEED · KT', String(knots), f.stalled ? 'STALL!' : `wind ${Math.round(Math.abs(f.windX))} m/s`, 54);
  tape(W - 102, altFt, 200, 'ALT · FT', String(altFt), `AGL ${agl} ft`, null);

  // --- centre reticle and target marker ---
  if (camera !== 'cockpit') {
    c.strokeStyle = 'rgba(255,255,255,0.75)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(W / 2, H / 2, 17, 0, Math.PI * 2);
    c.moveTo(W / 2 - 30, H / 2); c.lineTo(W / 2 - 20, H / 2);
    c.moveTo(W / 2 + 20, H / 2); c.lineTo(W / 2 + 30, H / 2);
    c.stroke();
    c.fillStyle = '#ffb340';
    c.beginPath(); c.arc(W / 2, H / 2, 2.6, 0, Math.PI * 2); c.fill();
  }
  // Off-screen / on-screen diamond for the active target.
  const wantHeading = Math.atan2(target.x - f.x, -(target.z - f.z));
  const rel = wrapAngle(wantHeading - f.heading);
  const mx = clamp(W / 2 + Math.tan(clamp(rel, -1.1, 1.1)) * H * 0.92, 130, W - 130);
  const my = clamp(H / 2 - Math.atan2(target.y - f.y, Math.max(dist, 80)) * H * 0.8, 110, H - 150);
  const pulse = 1 + Math.sin(time * 4.2) * 0.14;
  c.save();
  c.translate(mx, my); c.rotate(Math.PI / 4); c.scale(pulse, pulse);
  c.strokeStyle = '#ffb340'; c.lineWidth = 3;
  c.strokeRect(-11, -11, 22, 22);
  c.restore();
  c.fillStyle = '#ffb340';
  c.font = '800 12px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText(`${dist} m`, mx, my + 32);

  // --- warnings, bottom-centre ---
  const warnings = [];
  if (f.stalled) warnings.push(['STALL — nose down, add power', '#ff5a3c']);
  else if (agl < 260 && f.sink < -7 && !f.grounded) warnings.push(['SINK RATE — flare!', '#ffb340']);
  else if (agl < 420 && target.kind === 'ring') warnings.push(['LOW OVER THE ICE', '#ffd166']);
  if (f.fuel < 18 && f.fuel > 0) warnings.push(['LOW FUEL — land soon', '#ffb340']);
  if (f.fuel <= 0) warnings.push(['ENGINE STARVED — glide to the strip', '#ff5a3c']);
  warnings.slice(0, 2).forEach(([text, colour], i) => {
    if (Math.sin(time * 6) < -0.55 && i === 0 && f.stalled) return; // flash
    const y = H - 92 - i * 30;
    c.font = '900 19px system-ui, sans-serif';
    const w = c.measureText(text).width + 36;
    panel(c, W / 2 - w / 2, y - 24, w, 34, 9);
    c.fillStyle = colour;
    c.textAlign = 'center';
    c.fillText(text, W / 2, y);
  });

  // --- valley map, bottom-right ---
  const mw = 150, mh = 196, mx0 = W - mw - 16, my0 = H - mh - 16;
  panel(c, mx0, my0, mw, mh);
  c.fillStyle = '#9fc6dd';
  c.font = '800 10px system-ui, sans-serif';
  c.textAlign = 'left';
  c.fillText('ICEFALL VALLEY', mx0 + 10, my0 + 16);
  const mapX = (x) => mx0 + mw / 2 + clamp(x / 1500, -0.48, 0.48) * mw;
  const mapZ = (z) => my0 + 26 + clamp((2400 - z) / 7100, 0, 1) * (mh - 40);
  // Glacier spine.
  c.strokeStyle = 'rgba(140,205,240,0.5)';
  c.lineWidth = 13; c.lineCap = 'round';
  c.beginPath(); c.moveTo(mapX(0), mapZ(2300)); c.lineTo(mapX(0), mapZ(-4600)); c.stroke();
  // Strip.
  c.strokeStyle = '#ffb340'; c.lineWidth = 4;
  c.beginPath();
  c.moveTo(mapX(course.strip.x), mapZ(course.strip.z + course.strip.length / 2));
  c.lineTo(mapX(course.strip.x), mapZ(course.strip.z - course.strip.length / 2));
  c.stroke();
  // Tents.
  c.fillStyle = '#ff7a1a';
  for (const [tx, tz] of course.tents) {
    c.beginPath(); c.arc(mapX(tx), mapZ(tz), 3.4, 0, Math.PI * 2); c.fill();
  }
  // Rings: done green, active orange, ahead pale.
  course.rings.forEach(([rx, , rz], i) => {
    c.beginPath(); c.arc(mapX(rx), mapZ(rz), i === f.ringIndex ? 5 : 3.6, 0, Math.PI * 2);
    c.fillStyle = i < f.ringIndex ? '#3ddc84' : i === f.ringIndex ? '#ffb340' : 'rgba(207,230,244,0.75)';
    c.fill();
  });
  // The Kestrel, as a heading arrow.
  c.save();
  c.translate(mapX(f.x), mapZ(f.z));
  c.rotate(f.heading);
  c.fillStyle = '#fff';
  c.beginPath();
  c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(0, 3); c.lineTo(-5.5, 6);
  c.closePath(); c.fill();
  c.restore();

  // --- controls hint, bottom-left (fades after the first seconds) ---
  if (mode === 'flying' && f.time < 14) {
    panel(c, 16, H - 76, 430, 60);
    c.fillStyle = '#cfe6f4';
    c.font = '700 13px system-ui, sans-serif';
    c.textAlign = 'left';
    c.fillText('W/S throttle · ↑↓ pitch · ←→ bank · Shift boost · Space drop pod', 30, H - 48);
    c.fillText('C camera · G autopilot · P pause · R restart · M sound', 30, H - 27);
  }
}
