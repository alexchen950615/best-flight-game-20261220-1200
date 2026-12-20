// Glacier Rescue — software-3D canvas renderer. A projected heightfield
// valley, painter-sorted set dressing, rescue rings, the ski-plane in chase
// view and a lit instrument panel in cockpit view. No libraries, no assets:
// every pixel is drawn from the world model in world.js.

import { groundHeight, surfaceColour, terrainHeight } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function mixFog(rgb, fog, t) {
  return `rgb(${Math.round(lerp(rgb[0], fog[0], t))},${Math.round(lerp(rgb[1], fog[1], t))},${Math.round(lerp(rgb[2], fog[2], t))})`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 1280; this.H = 720;
    this.cam = { x: 0, y: 440, z: 1560 };
    this.orbitAngle = 0.7;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Camera basis from heading/pitch/roll. Chase and cockpit share the
  // airframe's attitude (camera rolls a little less, so the horizon tells
  // the truth); orbit swings wide for a hero view of the plane.
  cameraBasis(f, camera, dt) {
    let heading = f.heading, pitch = f.pitch * 0.82 - 0.045, roll = f.roll * 0.55;
    let back = 30, up = 9.5;
    if (camera === 'cockpit') { back = -1.5; up = 2.6; pitch = f.pitch; roll = f.roll * 0.85; }
    if (camera === 'orbit') {
      this.orbitAngle += dt * 0.14;
      heading = f.heading + Math.sin(this.orbitAngle) * 0.9;
      pitch = -0.1; roll = f.roll * 0.3; back = 46; up = 13;
    }
    const F = [Math.sin(heading) * Math.cos(pitch), Math.sin(pitch), -Math.cos(heading) * Math.cos(pitch)];
    const R0 = [Math.cos(heading), 0, Math.sin(heading)];
    const U0 = [R0[1] * F[2] - R0[2] * F[1], R0[2] * F[0] - R0[0] * F[2], R0[0] * F[1] - R0[1] * F[0]];
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const R = R0.map((v, i) => v * cr - U0[i] * sr);
    const U = U0.map((v, i) => v * cr + R0[i] * sr);
    const target = {
      x: f.x - F[0] * back + U[0] * up,
      y: f.y - F[1] * back + up,
      z: f.z - F[2] * back + U[2] * up,
    };
    if (camera === 'cockpit') { this.cam = target; }
    else {
      const k = 1 - Math.exp(-dt * 7);
      this.cam.x = lerp(this.cam.x, target.x, k);
      this.cam.y = lerp(this.cam.y, target.y, k);
      this.cam.z = lerp(this.cam.z, target.z, k);
    }
    this.F = F; this.R = R; this.U = U;
    this.focal = this.H * 0.92;
  }

  project(x, y, z) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    const zc = dx * this.F[0] + dy * this.F[1] + dz * this.F[2];
    if (zc < 3) return null;
    const xc = dx * this.R[0] + dy * this.R[1] + dz * this.R[2];
    const yc = dx * this.U[0] + dy * this.U[1] + dz * this.U[2];
    return {
      x: this.W / 2 + (xc / zc) * this.focal,
      y: this.H / 2 - (yc / zc) * this.focal,
      z: zc, s: this.focal / zc,
    };
  }

  poly(points, fill) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }

  drawSky(course, f) {
    const c = this.ctx, sky = course.sky;
    const grad = c.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, sky.top); grad.addColorStop(0.52, sky.mid);
    grad.addColorStop(0.78, sky.low); grad.addColorStop(1, sky.fog);
    c.fillStyle = grad; c.fillRect(0, 0, this.W, this.H);
    // Low sun off the east ridge, with a warm halo.
    const sunDir = { x: this.cam.x + 2600, y: this.cam.y + 620, z: this.cam.z - 1900 };
    const p = this.project(sunDir.x, sunDir.y, sunDir.z);
    if (p) {
      const halo = c.createRadialGradient(p.x, p.y, 4, p.x, p.y, this.H * 0.42);
      halo.addColorStop(0, 'rgba(255,214,150,0.85)');
      halo.addColorStop(0.18, 'rgba(255,190,110,0.32)');
      halo.addColorStop(1, 'rgba(255,190,110,0)');
      c.fillStyle = halo; c.fillRect(0, 0, this.W, this.H);
      c.beginPath(); c.arc(p.x, p.y, this.H * 0.035, 0, Math.PI * 2);
      c.fillStyle = sky.sun; c.fill();
    }
    // Far peak silhouettes, two parallax layers keyed to heading.
    for (const [amp, base, colour, par] of [
      [150, 0.60, 'rgba(74,104,138,0.55)', 260],
      [105, 0.66, 'rgba(52,80,112,0.7)', 430],
    ]) {
      c.beginPath();
      c.moveTo(0, this.H);
      for (let x = 0; x <= this.W; x += 24) {
        const a = f.heading * par + x * 0.004;
        const y = this.H * base - Math.abs(Math.sin(a * 1.7) * amp + Math.sin(a * 4.3) * amp * 0.4);
        c.lineTo(x, y);
      }
      c.lineTo(this.W, this.H); c.closePath();
      c.fillStyle = colour; c.fill();
    }
  }

  drawTerrain(course) {
    const fog = hexRgb(course.sky.fog);
    const step = 92, extent = 2350;
    const gx = Math.floor((this.cam.x - extent) / step) * step;
    const gz = Math.floor((this.cam.z - extent) / step) * step;
    const cells = [];
    for (let x = gx; x < this.cam.x + extent; x += step) {
      for (let z = gz; z < this.cam.z + extent; z += step) {
        const cx = x + step / 2, cz = z + step / 2;
        const dist = Math.hypot(cx - this.cam.x, cz - this.cam.z);
        if (dist > extent) continue;
        const ahead = (cx - this.cam.x) * this.F[0] + (cz - this.cam.z) * this.F[2];
        if (ahead < -step) continue;
        cells.push({ x, z, dist });
      }
    }
    cells.sort((a, b) => b.dist - a.dist);
    for (const cell of cells) {
      const corners = [
        [cell.x, cell.z], [cell.x + step, cell.z],
        [cell.x + step, cell.z + step], [cell.x, cell.z + step],
      ];
      const pts = [], hs = [];
      let ok = true;
      for (const [x, z] of corners) {
        const h = groundHeight(course, x, z);
        hs.push(h);
        const p = this.project(x, h, z);
        if (!p) { ok = false; break; }
        pts.push(p);
      }
      if (!ok) continue;
      const hAvg = (hs[0] + hs[1] + hs[2] + hs[3]) / 4;
      const slope = Math.max(Math.abs(hs[1] - hs[0]), Math.abs(hs[3] - hs[0])) / step;
      let rgb = surfaceColour(course, cell.x + step / 2, cell.z + step / 2, hAvg, slope);
      // Sun shading from the east: slopes facing it glow, west faces cool.
      const shade = clamp(0.86 + (hs[0] - hs[1]) / step * 0.55, 0.62, 1.14);
      rgb = rgb.map((v) => clamp(v * shade, 0, 255));
      const fogT = clamp((cell.dist - 850) / 2100, 0, 0.92);
      this.poly(pts, mixFog(rgb, fog, fogT));
    }
  }

  drawStrip(course, time) {
    const s = course.strip, c = this.ctx;
    const corner = (along, across, lift = 1.2) => {
      const x = s.x + across * Math.cos(s.heading) + along * Math.sin(s.heading);
      const z = s.z - along * Math.cos(s.heading) + across * Math.sin(s.heading);
      return this.project(x, groundHeight(course, x, z) + lift, z);
    };
    const quad = [corner(-s.length / 2, -s.width / 2), corner(s.length / 2, -s.width / 2),
                  corner(s.length / 2, s.width / 2), corner(-s.length / 2, s.width / 2)];
    if (quad.every(Boolean)) this.poly(quad, 'rgba(196,222,238,0.92)');
    // Centreline dashes and threshold bars, groomed into the snow.
    c.strokeStyle = 'rgba(255,150,40,0.95)'; c.lineCap = 'round';
    for (let a = -s.length / 2 + 30; a < s.length / 2 - 20; a += 64) {
      const p1 = corner(a, 0, 1.8), p2 = corner(a + 34, 0, 1.8);
      if (!p1 || !p2) continue;
      c.lineWidth = clamp(p1.s * 2.4, 1, 7);
      c.beginPath(); c.moveTo(p1.x, p1.y); c.lineTo(p2.x, p2.y); c.stroke();
    }
    for (const end of [-s.length / 2 + 12, s.length / 2 - 12]) {
      const p1 = corner(end, -s.width / 2 + 5, 1.8), p2 = corner(end, s.width / 2 - 5, 1.8);
      if (!p1 || !p2) continue;
      c.lineWidth = clamp(p1.s * 3.4, 1.5, 9);
      c.beginPath(); c.moveTo(p1.x, p1.y); c.lineTo(p2.x, p2.y); c.stroke();
    }
    // Edge lights blink in sequence toward the threshold — a lead-in cue.
    for (let i = 0; i <= 12; i++) {
      const along = -s.length / 2 + (s.length * i) / 12;
      for (const side of [-1, 1]) {
        const p = corner(along, side * (s.width / 2 + 3), 2.4);
        if (!p || p.z > 2600) continue;
        const on = (Math.floor(time * 2.4) + i) % 3 === 0;
        c.beginPath(); c.arc(p.x, p.y, clamp(p.s * 1.5, 1.2, 5), 0, Math.PI * 2);
        c.fillStyle = on ? '#ffd166' : 'rgba(255,209,102,0.35)'; c.fill();
      }
    }
  }

  drawRings(course, f, time) {
    const c = this.ctx;
    course.rings.forEach(([rx, ry, rz, rr], i) => {
      const state = i < f.ringIndex ? 'done' : i === f.ringIndex ? 'active' : 'next';
      if (state === 'done' && f.ringsHit <= i) return;
      const pts = [];
      for (let k = 0; k <= 36; k++) {
        const a = (k / 36) * Math.PI * 2;
        const p = this.project(rx + Math.cos(a) * rr, ry + Math.sin(a) * rr, rz);
        if (!p) return;
        pts.push(p);
      }
      const centre = this.project(rx, ry, rz);
      if (!centre || centre.z > 3200) return;
      const pulse = state === 'active' ? 1 + Math.sin(time * 4.2) * 0.16 : 1;
      c.beginPath();
      pts.forEach((p, k) => (k === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
      c.closePath();
      if (state === 'active') {
        c.fillStyle = 'rgba(255,150,40,0.13)'; c.fill();
        c.strokeStyle = '#ff9a2e'; c.lineWidth = clamp(centre.s * 3.2, 2.5, 13) * pulse;
        c.shadowColor = 'rgba(255,150,40,0.8)'; c.shadowBlur = 18;
        c.stroke(); c.shadowBlur = 0;
        c.strokeStyle = 'rgba(255,240,214,0.95)';
        c.lineWidth = clamp(centre.s * 1.1, 1, 4); c.stroke();
        // Number pennant above the active ring.
        c.fillStyle = '#ff9a2e';
        const label = `RING ${i + 1}`;
        c.font = `800 ${clamp(centre.s * 11, 11, 30)}px system-ui, sans-serif`;
        c.textAlign = 'center';
        c.fillText(label, centre.x, centre.y - rr * centre.s - 12);
      } else {
        c.strokeStyle = state === 'done' ? 'rgba(90,220,150,0.5)' : 'rgba(160,215,245,0.55)';
        c.lineWidth = clamp(centre.s * 1.8, 1.2, 7);
        c.stroke();
      }
      // Crosshair tick at the centre so a centred pass is a visible goal.
      if (state === 'active') {
        const r = clamp(centre.s * 7, 5, 22);
        c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 2;
        c.beginPath();
        c.moveTo(centre.x - r, centre.y); c.lineTo(centre.x + r, centre.y);
        c.moveTo(centre.x, centre.y - r); c.lineTo(centre.x, centre.y + r);
        c.stroke();
      }
    });
  }

  drawScenery(course, scenery, f, time) {
    const c = this.ctx;
    const items = [];
    const push = (x, y, z, kind, obj) => {
      const dist = Math.hypot(x - this.cam.x, y - this.cam.y, z - this.cam.z);
      if (dist < 2800) items.push({ x, y, z, kind, obj, dist });
    };
    for (const t of scenery.trees) push(t.x, t.h, t.z, 'tree', t);
    for (const cb of scenery.cabins) push(cb.x, cb.h, cb.z, 'cabin', cb);
    for (const fl of scenery.flags) push(fl.x, groundHeight(course, fl.x, fl.z), fl.z, 'flag', fl);
    for (const tn of scenery.tents) push(tn.x, tn.h, tn.z, 'tent', tn);
    for (const sr of scenery.seracs) push(sr.x, sr.h, sr.z, 'serac', sr);
    items.sort((a, b) => b.dist - a.dist);
    for (const it of items) {
      const p = this.project(it.x, it.y, it.z);
      if (!p || p.x < -160 || p.x > this.W + 160 || p.y < -160 || p.y > this.H + 160) continue;
      const s = p.s;
      if (it.kind === 'tree') {
        const h = 26 * it.obj.s * s, w = 9 * it.obj.s * s;
        if (h < 3) continue;
        c.fillStyle = it.obj.tone > 0.5 ? '#274d3a' : '#1e4232';
        for (let tier = 0; tier < 3; tier++) {
          const ty = p.y - h * tier * 0.3, tw = w * (1 - tier * 0.26);
          this.poly([{ x: p.x - tw, y: ty }, { x: p.x + tw, y: ty }, { x: p.x, y: ty - h * 0.52 }], c.fillStyle);
        }
        c.fillStyle = 'rgba(240,248,255,0.85)';
        this.poly([{ x: p.x - w * 0.34, y: p.y - h * 0.86 }, { x: p.x + w * 0.34, y: p.y - h * 0.86 },
                   { x: p.x, y: p.y - h * 1.08 }], c.fillStyle);
      } else if (it.kind === 'cabin') {
        const w = 34 * s, h = 15 * s;
        if (w < 4) continue;
        this.poly([{ x: p.x - w / 2, y: p.y }, { x: p.x + w / 2, y: p.y },
                   { x: p.x + w / 2, y: p.y - h }, { x: p.x - w / 2, y: p.y - h }], '#6b4a33');
        this.poly([{ x: p.x - w * 0.62, y: p.y - h }, { x: p.x + w * 0.62, y: p.y - h },
                   { x: p.x, y: p.y - h * 1.9 }], '#eef6fc');
        c.fillStyle = '#ffd166';
        c.fillRect(p.x - w * 0.28, p.y - h * 0.66, Math.max(2, w * 0.16), Math.max(2, h * 0.34));
        c.fillRect(p.x + w * 0.12, p.y - h * 0.66, Math.max(2, w * 0.16), Math.max(2, h * 0.34));
        // Woodsmoke drifting east.
        for (let i = 0; i < 4; i++) {
          const t = (time * 0.35 + i * 0.25) % 1;
          c.beginPath();
          c.arc(p.x + w * 0.3 + t * 46 * s, p.y - h * 1.9 - t * 44 * s,
                (4 + t * 13) * s, 0, Math.PI * 2);
          c.fillStyle = `rgba(235,242,248,${0.34 * (1 - t)})`; c.fill();
        }
      } else if (it.kind === 'tent') {
        const w = 30 * s, h = 15 * s;
        if (w < 3) continue;
        // Orange rescue tent with a pulsing marker ring on the snow.
        c.beginPath();
        c.ellipse(p.x, p.y, w * 1.5, w * 0.42, 0, 0, Math.PI * 2);
        c.strokeStyle = `rgba(255,122,26,${0.55 + 0.35 * Math.sin(time * 3.4)})`;
        c.lineWidth = clamp(s * 1.6, 1, 5); c.stroke();
        this.poly([{ x: p.x - w / 2, y: p.y }, { x: p.x + w / 2, y: p.y }, { x: p.x, y: p.y - h }], '#ff7a1a');
        this.poly([{ x: p.x, y: p.y }, { x: p.x + w / 2, y: p.y }, { x: p.x, y: p.y - h }], '#e05f0c');
        this.poly([{ x: p.x - w * 0.13, y: p.y }, { x: p.x + w * 0.13, y: p.y },
                   { x: p.x, y: p.y - h * 0.55 }], '#3a2413');
        // Signal flare smoke column so the drop zone reads from altitude.
        const grad = c.createLinearGradient(0, p.y - h, 0, p.y - h - 120 * s);
        grad.addColorStop(0, 'rgba(255,110,30,0.5)');
        grad.addColorStop(1, 'rgba(255,110,30,0)');
        c.fillStyle = grad;
        c.fillRect(p.x - 3 * s, p.y - h - 120 * s, 6 * s, 120 * s);
      } else if (it.kind === 'flag') {
        const h = 11 * s;
        if (h < 2.5) continue;
        c.strokeStyle = '#33414f'; c.lineWidth = clamp(s * 0.7, 1, 3);
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x, p.y - h); c.stroke();
        const wave = Math.sin(time * 6 + it.x * 0.05) * 2.2 * s;
        this.poly([{ x: p.x, y: p.y - h }, { x: p.x + 9 * s, y: p.y - h + 2.4 * s + wave },
                   { x: p.x, y: p.y - h + 5 * s }], '#ff5a3c');
      } else if (it.kind === 'serac') {
        const w = it.obj.s * s, h = it.obj.s * 1.5 * s;
        if (w < 3) continue;
        const lean = it.obj.lean * w;
        this.poly([{ x: p.x - w / 2, y: p.y }, { x: p.x + w / 2, y: p.y },
                   { x: p.x + lean, y: p.y - h }], 'rgba(178,216,238,0.95)');
        this.poly([{ x: p.x, y: p.y }, { x: p.x + w / 2, y: p.y },
                   { x: p.x + lean, y: p.y - h }], 'rgba(140,190,224,0.95)');
      }
    }
  }

  drawClouds(scenery, time) {
    const c = this.ctx;
    const sorted = [...scenery.clouds]
      .map((cl) => ({ cl, d: Math.hypot(cl.x - this.cam.x, cl.z - this.cam.z) }))
      .filter((e) => e.d < 4200)
      .sort((a, b) => b.d - a.d);
    for (const { cl } of sorted) {
      const x = cl.x + ((time * cl.drift) % 600);
      const p = this.project(x, cl.y, cl.z);
      if (!p) continue;
      const w = cl.s * p.s, h = w * 0.24;
      if (w < 14) continue;
      for (const [ox, oy, ow] of [[0, 0, 1], [-0.42, 0.16, 0.62], [0.45, 0.12, 0.7], [0.05, -0.24, 0.55]]) {
        c.beginPath();
        c.ellipse(p.x + ox * w, p.y + oy * h, w * ow * 0.5, h * ow, 0, 0, Math.PI * 2);
        c.fillStyle = 'rgba(248,251,255,0.62)';
        c.fill();
      }
      c.beginPath();
      c.ellipse(p.x, p.y + h * 0.42, w * 0.46, h * 0.5, 0, 0, Math.PI * 2);
      c.fillStyle = 'rgba(196,214,230,0.4)';
      c.fill();
    }
  }

  // The Kestrel from behind-above: high wing, orange tips, rescue cross,
  // ski undercarriage, blinking beacon. Screen-space, sized to the frame.
  drawPlane(f, time, camera) {
    const c = this.ctx;
    const scale = this.H / 720 * (camera === 'orbit' ? 0.82 : 1);
    const cx = this.W / 2, cy = this.H * 0.60 + f.pitch * this.H * 0.06;
    c.save();
    c.translate(cx, cy);
    c.rotate(f.roll * (camera === 'orbit' ? 0.7 : 0.45));
    c.scale(scale, scale);
    // Soft shadow blob is drawn in world space elsewhere; here the airframe.
    const wing = (side) => {
      this.poly([
        { x: side * 14, y: -16 }, { x: side * 168, y: 6 + Math.abs(f.roll) * 8 },
        { x: side * 176, y: 20 }, { x: side * 20, y: 12 },
      ], side < 0 ? '#f2f6fa' : '#e2ecf4');
      this.poly([
        { x: side * 128, y: 0 }, { x: side * 168, y: 6 + Math.abs(f.roll) * 8 },
        { x: side * 176, y: 20 }, { x: side * 132, y: 15 },
      ], '#ff7a1a');
      // Aileron hinge line.
      c.strokeStyle = 'rgba(70,95,115,0.55)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(side * 60, 8); c.lineTo(side * 150, 16); c.stroke();
    };
    wing(-1); wing(1);
    // Rescue cross on the left wing, RESCUE lettering on the right.
    c.fillStyle = '#e63329';
    c.fillRect(-104, -2, 30, 9); c.fillRect(-94, -12, 10, 29);
    c.save();
    c.translate(96, 12); c.rotate(0.045);
    c.fillStyle = '#c33d12'; c.font = '900 15px system-ui, sans-serif';
    c.textAlign = 'center'; c.fillText('RESCUE', 0, 0);
    c.restore();
    // Tailplane and fin.
    this.poly([{ x: -52, y: 66 }, { x: 52, y: 66 }, { x: 44, y: 80 }, { x: -44, y: 80 }], '#e8f0f6');
    this.poly([{ x: -52, y: 66 }, { x: -34, y: 66 }, { x: -36, y: 80 }, { x: -44, y: 80 }], '#ff7a1a');
    this.poly([{ x: 52, y: 66 }, { x: 34, y: 66 }, { x: 36, y: 80 }, { x: 44, y: 80 }], '#ff7a1a');
    this.poly([{ x: -5, y: 38 }, { x: 5, y: 38 }, { x: 7, y: 78 }, { x: -7, y: 78 }], '#ff7a1a');
    // Fuselage: tapered body, canopy glass, cheatline.
    const body = c.createLinearGradient(-26, 0, 26, 0);
    body.addColorStop(0, '#d7e4ee'); body.addColorStop(0.5, '#ffffff'); body.addColorStop(1, '#c3d5e2');
    this.poly([
      { x: -17, y: -58 }, { x: 17, y: -58 }, { x: 24, y: -6 }, { x: 15, y: 52 },
      { x: 6, y: 82 }, { x: -6, y: 82 }, { x: -15, y: 52 }, { x: -24, y: -6 },
    ], body);
    c.fillStyle = '#ff7a1a';
    c.fillRect(-23, 16, 46, 7);
    const glass = c.createLinearGradient(0, -52, 0, -8);
    glass.addColorStop(0, '#bfe6f7'); glass.addColorStop(1, '#2c5a7c');
    this.poly([
      { x: -14, y: -50 }, { x: 14, y: -50 }, { x: 17, y: -16 }, { x: -17, y: -16 },
    ], glass);
    c.fillStyle = 'rgba(255,255,255,0.75)';
    this.poly([{ x: -11, y: -48 }, { x: -3, y: -48 }, { x: -8, y: -20 }, { x: -14, y: -20 }], c.fillStyle);
    // Engine cowling hint and prop blur at the nose.
    c.beginPath(); c.ellipse(0, -60, 15, 7, 0, 0, Math.PI * 2);
    c.fillStyle = '#33414f'; c.fill();
    c.beginPath(); c.ellipse(0, -63, 58, 6.5, 0, 0, Math.PI * 2);
    c.fillStyle = `rgba(40,55,70,${0.10 + f.throttle * 0.16})`; c.fill();
    // Ski undercarriage on struts.
    c.strokeStyle = '#46586a'; c.lineWidth = 4; c.lineCap = 'round';
    for (const side of [-1, 1]) {
      c.beginPath(); c.moveTo(side * 14, 26); c.lineTo(side * 34, 56); c.stroke();
      c.beginPath(); c.moveTo(side * 10, 6); c.lineTo(side * 34, 56); c.stroke();
      c.strokeStyle = '#22303e'; c.lineWidth = 6;
      c.beginPath(); c.moveTo(side * 34, 40); c.lineTo(side * 34, 74); c.stroke();
      c.beginPath(); c.moveTo(side * 34, 40); c.quadraticCurveTo(side * 34, 30, side * 28, 27); c.stroke();
      c.strokeStyle = '#46586a'; c.lineWidth = 4;
    }
    // Navigation lights and the anti-collision beacon.
    const blink = Math.sin(time * 7) > 0.55;
    for (const [x, colour] of [[-174, '#ff4444'], [174, '#33dd77']]) {
      c.beginPath(); c.arc(x, 14, 4.5, 0, Math.PI * 2);
      c.fillStyle = colour; c.shadowColor = colour; c.shadowBlur = 12; c.fill(); c.shadowBlur = 0;
    }
    if (blink) {
      c.beginPath(); c.arc(0, 44, 5, 0, Math.PI * 2);
      c.fillStyle = '#ff2a1e'; c.shadowColor = '#ff2a1e'; c.shadowBlur = 20; c.fill(); c.shadowBlur = 0;
    }
    c.restore();
  }

  // Cockpit: windshield frame, cowling and prop arc, then the panel with
  // attitude indicator, airspeed, altimeter, heading and throttle quadrant.
  drawCockpit(f, time) {
    const c = this.ctx, W = this.W, H = this.H;
    // Cowling and prop blur low in the frame.
    c.beginPath(); c.ellipse(W / 2, H * 0.86, W * 0.17, H * 0.13, 0, Math.PI, Math.PI * 2);
    c.fillStyle = '#e8f0f6'; c.fill();
    c.beginPath(); c.ellipse(W / 2, H * 0.80, W * 0.30, H * 0.035, 0, 0, Math.PI * 2);
    c.fillStyle = `rgba(35,50,65,${0.08 + f.throttle * 0.13})`; c.fill();
    c.fillStyle = '#ff7a1a';
    c.fillRect(W / 2 - W * 0.17, H * 0.845, W * 0.34, 5);
    // Windshield pillars.
    c.fillStyle = '#1b2a38';
    this.poly([{ x: 0, y: 0 }, { x: W * 0.055, y: 0 }, { x: W * 0.16, y: H }, { x: 0, y: H }], c.fillStyle);
    this.poly([{ x: W, y: 0 }, { x: W * 0.945, y: 0 }, { x: W * 0.84, y: H }, { x: W, y: H }], c.fillStyle);
    c.fillRect(0, 0, W, H * 0.035);
    // Panel.
    const py = H * 0.735;
    const panelGrad = c.createLinearGradient(0, py, 0, H);
    panelGrad.addColorStop(0, '#2b3d4e'); panelGrad.addColorStop(1, '#141f2a');
    c.fillStyle = panelGrad;
    c.beginPath();
    c.moveTo(W * 0.07, H); c.lineTo(W * 0.10, py + 14);
    c.quadraticCurveTo(W / 2, py - H * 0.045, W * 0.90, py + 14);
    c.lineTo(W * 0.93, H); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(150,205,240,0.5)'; c.lineWidth = 2; c.stroke();
    const gauge = (x, y, r, label, fillFace = true) => {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
      if (fillFace) { c.fillStyle = '#0c1620'; c.fill(); }
      c.strokeStyle = '#7fa6bf'; c.lineWidth = 3; c.stroke();
      c.fillStyle = '#9fc6dd'; c.font = `700 ${Math.max(10, r * 0.24)}px system-ui, sans-serif`;
      c.textAlign = 'center'; c.fillText(label, x, y + r * 0.78);
    };
    const cy = py + H * 0.115, r = H * 0.082;
    // Attitude indicator: sky/ground ball that rolls and pitches with us.
    const ax = W * 0.365;
    c.save();
    c.beginPath(); c.arc(ax, cy, r, 0, Math.PI * 2); c.clip();
    c.translate(ax, cy); c.rotate(-f.roll);
    const pitchPx = f.pitch * r * 1.5;
    c.fillStyle = '#4d94c9'; c.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
    c.fillStyle = '#8a6a48'; c.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
    c.fillStyle = '#fff'; c.fillRect(-r * 1.6, pitchPx - 1.5, r * 3.2, 3);
    c.restore();
    gauge(ax, cy, r, 'ATTITUDE', false);
    c.strokeStyle = '#ffb340'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(ax - r * 0.62, cy); c.lineTo(ax - r * 0.2, cy); c.lineTo(ax, cy + r * 0.16);
    c.lineTo(ax + r * 0.2, cy); c.lineTo(ax + r * 0.62, cy); c.stroke();
    // Airspeed and altimeter needles.
    const dial = (x, label, frac, text) => {
      gauge(x, cy, r, label);
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
        c.strokeStyle = '#cfe6f4'; c.lineWidth = 2;
        c.beginPath();
        c.moveTo(x + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
        c.lineTo(x + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
        c.stroke();
      }
      const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
      c.strokeStyle = '#ffb340'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(x, cy);
      c.lineTo(x + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8); c.stroke();
      c.fillStyle = '#fff'; c.font = `800 ${r * 0.34}px system-ui, sans-serif`;
      c.textAlign = 'center'; c.fillText(text, x, cy + r * 0.52);
    };
    dial(W * 0.225, 'KNOTS', (f.speed * 1.94) / 240, String(Math.round(f.speed * 1.94)));
    dial(W * 0.505, 'ALT FT', (f.y * 3.28 % 1000) / 1000, String(Math.round(f.y * 3.28)));
    // Heading card.
    const hx = W * 0.645;
    gauge(hx, cy, r, 'HEADING');
    const hdg = ((f.heading * 180 / Math.PI) % 360 + 360) % 360;
    c.save();
    c.beginPath(); c.arc(hx, cy, r * 0.94, 0, Math.PI * 2); c.clip();
    c.translate(hx, cy); c.rotate(-f.heading);
    c.fillStyle = '#eaf4fb'; c.font = `800 ${r * 0.36}px system-ui, sans-serif`; c.textAlign = 'center';
    for (const [deg, label] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']]) {
      const a = deg * Math.PI / 180;
      c.fillText(label, Math.sin(a) * r * 0.62, -Math.cos(a) * r * 0.62 + r * 0.13);
    }
    c.restore();
    c.fillStyle = '#ffb340';
    this.poly([{ x: hx - 7, y: cy - r * 0.98 }, { x: hx + 7, y: cy - r * 0.98 }, { x: hx, y: cy - r * 0.8 }], c.fillStyle);
    c.fillStyle = '#fff'; c.font = `800 ${r * 0.34}px system-ui, sans-serif`;
    c.textAlign = 'center'; c.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, hx, cy + r * 0.52);
    // Throttle quadrant with a moving lever, plus the rescue placard.
    const qx = W * 0.80, qy = cy - r * 0.85, qh = r * 1.7;
    c.fillStyle = '#0c1620';
    c.beginPath(); c.roundRect(qx - 26, qy, 52, qh, 10); c.fill();
    c.strokeStyle = '#7fa6bf'; c.lineWidth = 2; c.stroke();
    c.strokeStyle = '#456'; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(qx, qy + 12); c.lineTo(qx, qy + qh - 12); c.stroke();
    const ly = qy + qh - 12 - f.throttle * (qh - 24);
    c.beginPath(); c.arc(qx, ly, 13, 0, Math.PI * 2);
    c.fillStyle = f.boost ? '#ff5a3c' : '#ffb340'; c.fill();
    c.fillStyle = '#9fc6dd'; c.font = '700 11px system-ui, sans-serif'; c.textAlign = 'center';
    c.fillText('THR', qx, qy + qh + 16);
    c.fillStyle = '#ffb340'; c.font = `900 ${H * 0.021}px system-ui, sans-serif`;
    c.fillText('KESTREL · ALPINE RESCUE', W / 2, py + H * 0.028);
    // Yoke that turns with the bank.
    c.save();
    c.translate(W * 0.365, H * 0.97); c.rotate(f.roll * 0.8);
    c.strokeStyle = '#0c1620'; c.lineWidth = 13; c.lineCap = 'round';
    c.beginPath(); c.arc(0, 0, W * 0.055, Math.PI * 1.12, Math.PI * 1.88); c.stroke();
    c.restore();
    // Warning lamps.
    const lamp = (x, label, on, colour) => {
      c.beginPath(); c.arc(x, py + H * 0.055, 8, 0, Math.PI * 2);
      c.fillStyle = on ? colour : 'rgba(120,150,170,0.35)';
      if (on) { c.shadowColor = colour; c.shadowBlur = 14; }
      c.fill(); c.shadowBlur = 0;
      c.fillStyle = '#9fc6dd'; c.font = '700 10px system-ui, sans-serif';
      c.textAlign = 'center'; c.fillText(label, x, py + H * 0.055 + 22);
    };
    lamp(W * 0.60, 'STALL', f.stalled && Math.sin(time * 9) > 0, '#ff4444');
    lamp(W * 0.655, 'FUEL', f.fuel < 22, '#ffb340');
    lamp(W * 0.71, 'AUTO', f.autopilot, '#3ddc84');
  }

  drawPodsAndParticles(pods, particles, course) {
    const c = this.ctx;
    for (const pod of pods) {
      const p = this.project(pod.x, pod.y, pod.z);
      if (!p) continue;
      const s = clamp(p.s * 3.2, 2, 26);
      // Parachute canopy and the orange supply crate beneath it.
      c.beginPath(); c.arc(p.x, p.y - s * 1.5, s * 1.25, Math.PI, Math.PI * 2);
      c.fillStyle = '#ff7a1a'; c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(p.x - s * 1.25, p.y - s * 1.5); c.lineTo(p.x, p.y);
      c.moveTo(p.x + s * 1.25, p.y - s * 1.5); c.lineTo(p.x, p.y);
      c.stroke();
      c.fillStyle = '#e05f0c';
      c.fillRect(p.x - s * 0.55, p.y, s * 1.1, s * 0.9);
      c.fillStyle = '#fff';
      c.fillRect(p.x - s * 0.34, p.y + s * 0.32, s * 0.68, s * 0.24);
      c.fillRect(p.x - s * 0.12, p.y + s * 0.12, s * 0.24, s * 0.64);
    }
    for (const pt of particles) {
      const p = this.project(pt.x, pt.y, pt.z);
      if (!p) continue;
      const r = clamp(pt.size * p.s, 1, 15);
      c.beginPath(); c.arc(p.x, p.y, r, 0, Math.PI * 2);
      c.fillStyle = pt.colour.replace('A', String(clamp(pt.life, 0, 1) * 0.75));
      c.fill();
    }
  }

  // Blowing snow streaks: gentle in calm air, a white rush in the storm.
  drawSnow(f, time, intensity) {
    if (intensity <= 0.02) return;
    const c = this.ctx;
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    c.lineWidth = 1.6; c.lineCap = 'round';
    const n = Math.round(90 * intensity);
    for (let i = 0; i < n; i++) {
      const seed = i * 127.1;
      const x = ((seed * 13.7 + time * (140 + f.speed * 3.4)) % (this.W + 120)) - 60;
      const y = ((seed * 7.3 + time * 190) % (this.H + 80)) - 40;
      const len = 7 + f.speed * 0.22;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - len, y + len * 0.34); c.stroke();
    }
  }

  // Plane shadow on the snow: the landing cue every ski pilot watches.
  drawShadow(course, f) {
    const g = groundHeight(course, f.x, f.z);
    const p = this.project(f.x, g + 1.5, f.z);
    if (!p) return;
    const agl = Math.max(0, f.y - g);
    const w = clamp(p.s * 26 * (1 + agl / 500), 4, 190);
    const alpha = clamp(0.42 - agl / 900, 0.05, 0.42);
    const c = this.ctx;
    c.save();
    c.translate(p.x, p.y); c.rotate(-f.heading * 0.25);
    c.beginPath(); c.ellipse(0, 0, w, w * 0.26, 0, 0, Math.PI * 2);
    c.fillStyle = `rgba(24,44,66,${alpha})`; c.fill();
    c.beginPath(); c.ellipse(0, 0, w * 0.22, w * 0.42, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  draw(state, dt) {
    const { course, scenery, f, camera, time, pods, particles } = state;
    this.cameraBasis(f, camera, dt);
    this.drawSky(course, f);
    this.drawClouds(scenery, time);
    this.drawTerrain(course);
    this.drawStrip(course, time);
    this.drawShadow(course, f);
    this.drawScenery(course, scenery, f, time);
    this.drawRings(course, f, time);
    this.drawPodsAndParticles(pods, particles, course);
    if (camera === 'cockpit') this.drawCockpit(f, time);
    else this.drawPlane(f, time, camera);
    const storm = course.id === 'storm' ? 1 : course.id === 'crevasse' ? 0.35 : 0.12;
    this.drawSnow(f, time, storm * clamp(f.speed / 70, 0.3, 1));
  }
}
