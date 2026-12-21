// EMBERWING — Sunset Archipelago Courier. Boot, fixed-step game loop, screen flow
// (title -> sortie -> pause / delivery complete / sortie lost), best-score storage and the
// ?shot= screenshot scenes. The canvas is a fixed 1280x720 logical area scaled to the window
// with devicePixelRatio-aware backing store, letterboxed on any aspect.

import { BEST_KEY, FIELD, STEP } from './config.js';
import {
  EVENT_CRASH, EVENT_FUEL, EVENT_HIT, EVENT_LANDED, EVENT_PICKUP, EVENT_RING, EVENT_STALL, World,
} from './world.js';
import {
  Renderer, SCREEN_DONE, SCREEN_OVER, SCREEN_PAUSE, SCREEN_PLAY, SCREEN_TITLE,
} from './render.js';
import { Input } from './input.js';
import { GameAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  canvas.style.width = innerWidth + 'px';
  canvas.style.height = innerHeight + 'px';
}
addEventListener('resize', fitCanvas);
fitCanvas();

const world = new World();
const renderer = new Renderer(ctx);
const input = new Input(canvas);
const audio = new GameAudio();
let screen = SCREEN_TITLE;
let view = 'chase';
let best = Number(localStorage.getItem(BEST_KEY) || 0) || 0;

// Screenshot scenes render one frozen, deterministic frame (see shots.js and shots.json).
const shotName = new URLSearchParams(location.search).get('shot');
let frozen = false;
if (shotName) {
  const staged = stageShot(shotName, world);
  screen = staged.screen; view = staged.view; best = staged.best;
  renderer.time = 12.35;
  frozen = true;
}

function announce(text) { status.textContent = text; }

function startSortie(index = world.missionIndex) {
  world.reset(index);
  screen = SCREEN_PLAY;
  audio.ensure();
  announce(world.mission.name + '. ' + world.mission.brief);
}

function handleAction(action) {
  if (action === 'camera') { view = view === 'chase' ? 'cockpit' : 'chase'; return; }
  if (action === 'mute') { announce(audio.toggleMute() ? 'Sound off' : 'Sound on'); return; }
  if (action.startsWith('mission')) {
    const index = Number(action.slice(7));
    if (screen === SCREEN_TITLE) { world.reset(index); announce(world.mission.name); }
    else startSortie(index);
    return;
  }
  if (action === 'pause') {
    if (screen === SCREEN_PLAY) screen = SCREEN_PAUSE;
    else if (screen === SCREEN_PAUSE) screen = SCREEN_PLAY;
    return;
  }
  if (action === 'restart') { startSortie(); return; }
  if (action === 'confirm') {
    audio.ensure();
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startSortie();
    else if (screen === SCREEN_DONE) {
      startSortie(Math.min(world.missionIndex + 1, 2));
    } else if (screen === SCREEN_PAUSE) screen = SCREEN_PLAY;
  }
}

function reactTo(events) {
  const s = world.state;
  if (events & EVENT_RING) audio.ring(s.lastCentre);
  if (events & EVENT_PICKUP) audio.pickup();
  if (events & EVENT_HIT) audio.hit();
  if (events & EVENT_STALL) audio.stall();
  if (events & EVENT_FUEL) audio.fuelOut();
  if (events & EVENT_LANDED) {
    audio.landed(s.grade);
    screen = SCREEN_DONE;
    if (s.score > best) { best = s.score; localStorage.setItem(BEST_KEY, String(best)); }
    announce('Delivery complete. Landing grade ' + s.grade + ', score ' + s.score);
  }
  if (events & EVENT_CRASH) {
    audio.crash();
    screen = SCREEN_OVER;
    announce('Sortie lost. ' + s.message);
  }
}

// Title-screen attract mode: the plane cruises the course on autopilot behind the menu.
function attract(dt) {
  const s = world.state, target = world.target;
  if (!target) return;
  const want = Math.atan2(target.x - s.x, target.z - s.z);
  let diff = want - s.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const roll = Math.max(-1, Math.min(1, diff * 1.6));
  const pitch = Math.max(-1, Math.min(1, (target.y + 30 - s.y) / 160));
  world.step(dt, { roll, pitch, throttleDelta: 0, boost: false });
  if (s.phase === 'done' || s.phase === 'crashed' || s.phase === 'land') world.reset(world.missionIndex);
}

let last = performance.now(), accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min((now - last) / 1000, 0.12);
  last = now;
  for (const action of input.drain()) handleAction(action);
  if (!frozen) {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      if (screen === SCREEN_PLAY) reactTo(world.step(STEP, input.controls()));
      else if (screen === SCREEN_TITLE) attract(STEP);
    }
    audio.update(world.state, screen === SCREEN_PLAY);
  }
  // Letterbox the 1280x720 logical field into the window.
  const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d1020';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale,
    (canvas.width - FIELD.width * scale) / 2, (canvas.height - FIELD.height * scale) / 2);
  renderer.draw(world, screen, view, best, frozen);
}
requestAnimationFrame(frame);
announce('Emberwing, Sunset Archipelago Courier. Press Enter to fly the Dawn Mail Run.');
