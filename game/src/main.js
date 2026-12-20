// Glacier Rescue — game shell: input, state machine (title demo, flying,
// paused, results), supply pods, particles, scoring events and the frame
// loop. The flight model lives in flight.js, the world in world.js, the
// drawing in render.js + hud.js, the sound in audio.js.

import { COURSES, CAMERAS, SCORE } from './config.js';
import { buildScenery, groundHeight } from './world.js';
import { newFlight, stepFlight, finalScore } from './flight.js';
import { Renderer } from './render.js';
import { drawHud } from './hud.js';
import { RescueAudio } from './audio.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const canvas = document.getElementById('sky');
const renderer = new Renderer(canvas);
const audio = new RescueAudio();

const game = {
  mode: 'title',            // title | flying | paused | results
  courseIndex: 0,
  course: COURSES[0],
  scenery: buildScenery(COURSES[0]),
  f: null,
  camera: 'chase',
  time: 0,
  pods: [],
  particles: [],
  keys: new Set(),
  mouse: { x: 0.5, y: 0.5, active: false },
  resultTimer: 0,
  stallBeepAt: 0,
  best: Number(localStorage.getItem('glacier-rescue-best') || 0),
};

function resetFlight(demo) {
  game.f = newFlight(game.course);
  game.f.autopilot = demo;
  game.pods = [];
  game.particles = [];
  game.resultTimer = 0;
  renderer.cam = { x: game.f.x, y: game.f.y + 10, z: game.f.z + 34 };
}
resetFlight(true);

function selectCourse(index) {
  game.courseIndex = clamp(index, 0, COURSES.length - 1);
  game.course = COURSES[game.courseIndex];
  game.scenery = buildScenery(game.course);
  resetFlight(game.mode === 'title');
  renderCourseList();
}

function renderCourseList() {
  const box = document.getElementById('courses');
  box.innerHTML = COURSES.map((co, i) => `
    <div class="course ${i === game.courseIndex ? 'sel' : ''}">
      <span><b>${co.name}</b> — ${co.brief}</span>
      <span class="meta">${co.rings.length} rings · par ${co.par}s</span>
    </div>`).join('');
  document.getElementById('best').textContent = game.best > 0
    ? `Best sortie score: ${game.best.toLocaleString('en-US')} — beat it, pilot.`
    : 'No sorties logged yet. The climbers are counting on you.';
}
renderCourseList();

let toastTimer = 0;
function toast(text, ms = 2200) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.opacity = '0'; }, ms);
}

function startSortie() {
  audio.ensure();
  resetFlight(false);
  game.mode = 'flying';
  game.camera = 'chase';
  document.getElementById('title').style.display = 'none';
  document.getElementById('results').style.display = 'none';
  toast(`${game.course.name} — thread the orange rings!`);
  audio.click();
}

function backToBase() {
  game.mode = 'title';
  resetFlight(true);
  document.getElementById('title').style.display = 'block';
  document.getElementById('results').style.display = 'none';
  renderCourseList();
}

function showResults() {
  game.mode = 'results';
  const f = game.f;
  const { rows, total } = finalScore(game.course, f);
  const crashed = f.landing && f.landing.kind === 'crashed';
  document.getElementById('resTitle').textContent = crashed
    ? 'The Kestrel is down' : 'Sortie complete — climbers supplied';
  document.getElementById('resGrade').textContent = f.landing ? f.landing.grade : '—';
  document.getElementById('resTable').innerHTML =
    rows.map(([a, b, pts]) => `<tr><td>${a}</td><td>${b}</td><td>${pts.toLocaleString('en-US')}</td></tr>`).join('')
    + `<tr><td><b>Total</b></td><td></td><td><b>${total.toLocaleString('en-US')}</b></td></tr>`;
  document.getElementById('results').style.display = 'block';
  if (total > game.best) {
    game.best = total;
    localStorage.setItem('glacier-rescue-best', String(total));
  }
}

function burst(x, y, z, colour, n, speed, size, life = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, up = Math.random() * 0.9;
    game.particles.push({
      x, y, z,
      vx: Math.cos(a) * speed * Math.random(), vy: up * speed, vz: Math.sin(a) * speed * Math.random(),
      size: size * (0.6 + Math.random() * 0.8), life: life * (0.6 + Math.random() * 0.7),
      maxLife: life, colour,
    });
  }
}

function dropPod() {
  const f = game.f;
  if (game.mode !== 'flying' || f.pods <= 0 || f.grounded) return;
  f.pods--;
  game.pods.push({
    x: f.x, y: f.y - 3, z: f.z,
    vx: Math.sin(f.heading) * f.speed * 0.92, vy: f.sink - 2,
    vz: -Math.cos(f.heading) * f.speed * 0.92, chute: 0,
  });
  audio.podDrop();
  toast(f.pods > 0 ? `Pod away — ${f.pods} left aboard` : 'Last pod away!', 1400);
}

function updatePods(dt) {
  const f = game.f;
  for (const pod of game.pods) {
    pod.chute = Math.min(1, pod.chute + dt * 0.8);
    const drag = 1 - Math.exp(-dt * (0.25 + pod.chute * 1.5));
    pod.vx += (f.windX * 0.7 - pod.vx) * drag;
    pod.vz += (0 - pod.vz) * drag;
    pod.vy += ((-7.5) - pod.vy) * (1 - Math.exp(-dt * (0.4 + pod.chute * 2.2)));
    pod.x += pod.vx * dt; pod.y += pod.vy * dt; pod.z += pod.vz * dt;
    const ground = groundHeight(game.course, pod.x, pod.z);
    if (pod.y <= ground + 1 && !pod.landed) {
      pod.landed = true;
      pod.y = ground + 1;
      let nearest = Infinity;
      for (const [tx, tz] of game.course.tents) {
        nearest = Math.min(nearest, Math.hypot(pod.x - tx, pod.z - tz));
      }
      if (nearest < 58) {
        f.podsHit++; f.score += SCORE.podHit;
        toast('🎯 Pod on the tent — climbers supplied! +900');
        audio.podHit();
        burst(pod.x, pod.y + 4, pod.z, 'rgba(255,150,40,A)', 26, 13, 2.6, 1.1);
      } else if (nearest < 140) {
        f.podsNear++; f.score += SCORE.podNear;
        toast(`Pod ${Math.round(nearest)} m from the tent — close. +350`);
        audio.podHit();
        burst(pod.x, pod.y + 3, pod.z, 'rgba(240,248,255,A)', 18, 10, 2.4, 0.9);
      } else {
        toast(`Pod lost in the snow, ${Math.round(nearest)} m out.`);
        audio.missed();
        burst(pod.x, pod.y + 3, pod.z, 'rgba(220,235,248,A)', 16, 9, 2.4, 0.9);
      }
    }
  }
  game.pods = game.pods.filter((p) => !p.landed || game.time - (p.landedAt ??= game.time) < 6);
}

function updateParticles(dt) {
  for (const pt of game.particles) {
    pt.life -= dt / pt.maxLife;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= 6 * dt;
    pt.vx *= 1 - dt * 0.8; pt.vz *= 1 - dt * 0.8;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
}

function readInput() {
  const k = game.keys;
  let pitchIn = (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);
  let rollIn = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0);
  const throttleIn = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
  if (game.mouse.active && pitchIn === 0 && rollIn === 0 && game.mode === 'flying') {
    rollIn = clamp((game.mouse.x - 0.5) * 2.4, -1, 1);
    pitchIn = clamp((0.5 - game.mouse.y) * 2.2, -1, 1);
    if (Math.abs(rollIn) < 0.08) rollIn = 0;
    if (Math.abs(pitchIn) < 0.08) pitchIn = 0;
  }
  game.f.boost = k.has('ShiftLeft') || k.has('ShiftRight');
  return { pitchIn, rollIn, throttleIn };
}

function handleEvents(events) {
  const f = game.f;
  for (const ev of events) {
    if (game.mode === 'title') continue; // the demo flies silently
    if (ev === 'ring') { toast(`Ring ${f.ringsHit} threaded! +${SCORE.ring}`); audio.ring(false); }
    if (ev === 'ring-centre') { toast('Dead centre! Bonus points.'); audio.ring(true); }
    if (ev === 'ring-missed') { toast('Ring missed — keep flying, the strip still counts.'); audio.missed(); }
    if (ev === 'fuel-empty') { toast('Fuel exhausted — glide her home!'); audio.missed(); }
    if (ev === 'landed') {
      toast(f.landing.grade === 'S' ? 'Greased it! A textbook ski landing.' : 'Down safe on the glacier strip!');
      audio.landed(f.landing.grade);
      burst(f.x, f.y, f.z, 'rgba(245,250,255,A)', 42, 16, 3.2, 1.2);
    }
    if (ev === 'landed-hard') { toast('Heavy arrival — the skis held.'); audio.scrape(); burst(f.x, f.y, f.z, 'rgba(245,250,255,A)', 50, 20, 3.6, 1.2); }
    if (ev === 'landed-rough') { toast('Rough snow landing — airframe bent, crew safe.'); audio.scrape(); burst(f.x, f.y, f.z, 'rgba(230,240,250,A)', 60, 24, 4, 1.4); }
    if (ev === 'crashed') { toast('She went in hard. Rescue beacon is transmitting…'); audio.crash(); burst(f.x, f.y + 3, f.z, 'rgba(90,90,95,A)', 70, 26, 5, 2.2); }
    if (ev.startsWith('landed') || ev === 'crashed') game.resultTimer = 1.6;
  }
}

// One simulation tick, independent of rendering so tests can fast-forward.
function step(dt) {
  game.time += dt;
  const f = game.f;
  if (game.mode === 'title') {
    // Attract mode: the autopilot flies the course behind the title panel.
    handleEvents(stepFlight(game.course, f, { pitchIn: 0, rollIn: 0, throttleIn: 0 }, dt));
    if (f.grounded || f.time > 95) resetFlight(true);
    updatePods(dt); updateParticles(dt);
    return;
  }
  if (game.mode !== 'flying') return;
  handleEvents(stepFlight(game.course, f, readInput(), dt));
  updatePods(dt);
  updateParticles(dt);
  // Exhaust puffs and low-level snow spray sell the speed.
  if (!f.grounded && Math.random() < 0.55) {
    game.particles.push({
      x: f.x - Math.sin(f.heading) * 8, y: f.y - 1, z: f.z + Math.cos(f.heading) * 8,
      vx: 0, vy: 1.5, vz: 0, size: 0.9 + f.throttle * 1.1, life: 0.55, maxLife: 0.55,
      colour: 'rgba(235,242,248,A)',
    });
  }
  const agl = f.y - groundHeight(game.course, f.x, f.z);
  if (!f.grounded && agl < 26 && Math.random() < 0.8) {
    burst(f.x, f.y - agl + 2, f.z, 'rgba(248,252,255,A)', 2, 9, 3, 0.7);
  }
  if (f.stalled && game.time > game.stallBeepAt) {
    audio.stall();
    game.stallBeepAt = game.time + 0.55;
  }
  if (game.resultTimer > 0) {
    game.resultTimer -= dt;
    if (game.resultTimer <= 0) showResults();
  }
  audio.update(f, true);
}

let lastTs = performance.now();
function frame(ts) {
  const dt = clamp((ts - lastTs) / 1000, 0.001, 0.05);
  lastTs = ts;
  if (game.mode !== 'paused') step(dt);
  renderer.draw({
    course: game.course, scenery: game.scenery, f: game.f,
    camera: game.mode === 'title' ? 'chase' : game.camera,
    time: game.time, pods: game.pods, particles: game.particles,
  }, dt);
  if (game.mode === 'flying' || game.mode === 'paused' || game.mode === 'results') {
    drawHud(renderer.ctx, renderer.W, renderer.H, {
      course: game.course, f: game.f, camera: game.camera,
      time: game.time, mode: game.mode,
    });
  }
  requestAnimationFrame(frame);
}

// --- input wiring ---
window.addEventListener('resize', () => renderer.resize());
renderer.resize();

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  audio.ensure();
  if (e.repeat) { game.keys.add(e.code); return; }
  game.keys.add(e.code);
  const f = game.f;
  if (game.mode === 'title') {
    if (e.code === 'Digit1') selectCourse(0);
    if (e.code === 'Digit2') selectCourse(1);
    if (e.code === 'Digit3') selectCourse(2);
    if (e.code === 'Enter' || e.code === 'Space') startSortie();
    return;
  }
  if (game.mode === 'results') {
    if (e.code === 'Enter') startSortie();
    if (e.code === 'Escape') backToBase();
    return;
  }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    game.mode = game.mode === 'paused' ? 'flying' : 'paused';
    document.getElementById('paused').style.display = game.mode === 'paused' ? 'block' : 'none';
    return;
  }
  if (game.mode !== 'flying') return;
  if (e.code === 'KeyC') {
    const next = (CAMERAS.indexOf(game.camera) + 1) % CAMERAS.length;
    game.camera = CAMERAS[next];
    toast(`Camera: ${game.camera}`, 1100);
    audio.click();
  }
  if (e.code === 'KeyG') {
    f.autopilot = !f.autopilot;
    toast(f.autopilot ? 'Autopilot assist engaged' : 'You have the controls', 1400);
    audio.click();
  }
  if (e.code === 'Space') dropPod();
  if (e.code === 'KeyR') startSortie();
  if (e.code === 'KeyM') toast(audio.toggleMute() ? 'Sound off' : 'Sound on', 1100);
});
window.addEventListener('keyup', (e) => game.keys.delete(e.code));
window.addEventListener('mousemove', (e) => {
  game.mouse.x = e.clientX / window.innerWidth;
  game.mouse.y = e.clientY / window.innerHeight;
  game.mouse.active = true;
});
window.addEventListener('mousedown', () => {
  audio.ensure();
  if (game.mode === 'title') startSortie();
});

// --- screenshot staging: ?shot=cover|title|cockpit|results ---
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  document.getElementById('toast').style.display = 'none';
  let f = game.f;
  if (shot === 'cover' || shot === 'cockpit') {
    startSortie();
    f = game.f;
    const [rx, ry, rz] = game.course.rings[0];
    Object.assign(f, {
      x: rx + 26, y: ry + 14, z: rz + 430, heading: -0.05, pitch: 0.03,
      roll: -0.22, speed: 66, throttle: 0.74, autopilot: true, time: 18,
    });
    renderer.cam = { x: f.x, y: f.y + 10, z: f.z + 34 };
    game.camera = shot === 'cockpit' ? 'cockpit' : 'chase';
  } else if (shot === 'results') {
    startSortie();
    f = game.f;
    Object.assign(f, {
      x: game.course.strip.x, y: 4.2, z: game.course.strip.z + 60,
      heading: 0, pitch: 0, roll: 0, speed: 12, throttle: 0,
      ringsHit: 6, ringIndex: 6, centreScore: 940, podsHit: 2, podsNear: 0,
      pods: 1, fuel: 57, hull: 100, time: 131, grounded: true,
      landing: { kind: 'landed', grade: 'S', points: 1900, onStrip: true },
    });
    showResults();
  }
  // title shot: the attract-mode demo behind the panel, mid-course.
  if (shot === 'title') {
    Object.assign(f, { x: -40, y: 470, z: 760, heading: 0.04, roll: 0.14, pitch: 0.02, speed: 64, throttle: 0.7 });
    renderer.cam = { x: f.x, y: f.y + 10, z: f.z + 34 };
  }
}

// Test hook: lets a headless browser drive real keys and fast-forward the
// simulation to prove the autopilot can finish a course and land.
window.__game = {
  game, step, startSortie, selectCourse, dropPod,
  state: () => ({
    mode: game.mode, camera: game.camera,
    x: game.f.x, y: game.f.y, z: game.f.z, heading: game.f.heading,
    pitch: game.f.pitch, roll: game.f.roll, speed: game.f.speed,
    throttle: game.f.throttle, boost: game.f.boost, fuel: game.f.fuel,
    ringIndex: game.f.ringIndex, ringsHit: game.f.ringsHit,
    pods: game.f.pods, podsHit: game.f.podsHit, score: game.f.score,
    grounded: game.f.grounded, autopilot: game.f.autopilot,
    landing: game.f.landing || null, time: game.f.time,
  }),
};

requestAnimationFrame(frame);
