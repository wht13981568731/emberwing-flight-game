// Renderer: a hand-written software 3D pipeline on Canvas 2D. It projects a heightfield
// archipelago (shaded, fogged, sun-lit), sea with glitter, clouds, trees, a village, a
// lighthouse, balloons, boats, the golden ring course and the flare-lit home runway, then
// draws the courier plane in chase view or a lit instrument cockpit, plus the full HUD:
// compass tape, speed and altitude tapes, fuel and hull, minimap, target marker, warnings.
// No images, no libraries, no network: every pixel is computed here.

import { FIELD, FONT, ISLANDS, PHASES, RUNWAY } from './config.js';
import { hash2, onRunway, terrainHeight } from './world.js';

export const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSE = 'pause',
  SCREEN_DONE = 'done', SCREEN_OVER = 'over';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

function mix(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}
function css(c, a = 1) { return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; }

/** Terrain colour by height band and slope, before fog. */
function groundColour(h, slope, phase) {
  let c;
  if (h < 1.5) c = [232, 205, 150];                    // sand
  else if (h < 60) c = [86, 156, 84];                  // low green
  else if (h < 170) c = [58, 128, 72];                 // forest
  else if (h < 300) c = [112, 116, 78];                // scrub
  else if (h < 440) c = [150, 104, 74];                // red rock
  else c = [168, 158, 152];                            // pale summit
  if (slope > 0.55) c = mix(c, [128, 92, 70], clamp((slope - 0.55) * 1.6, 0, 0.8));
  const shade = phase.ambient * (1 - clamp(slope, 0, 1) * 0.34);
  return [c[0] * shade, c[1] * shade, c[2] * shade];
}

export class Renderer {
  constructor(ctx) { this.ctx = ctx; this.time = 0; this.particles = []; }

  /** Build the camera basis for this frame and return a project(x,y,z) closure. */
  camera(world, view) {
    const s = world.state;
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    const back = view === 'cockpit' ? 0 : 42, lift = view === 'cockpit' ? 4.5 : 15;
    const cam = { x: s.x - fx * back, y: s.y + lift, z: s.z - fz * back };
    const pitch = s.pitch * (view === 'cockpit' ? 0.9 : 0.55) - (view === 'cockpit' ? 0.02 : 0.10);
    const fwd = { x: fx * Math.cos(pitch), y: Math.sin(pitch), z: fz * Math.cos(pitch) };
    const right = { x: fz, y: 0, z: -fx };
    // World axes (x east, y up, z north) are left-handed, so up = fwd x right.
    const up = {
      x: fwd.y * right.z - fwd.z * right.y,
      y: fwd.z * right.x - fwd.x * right.z,
      z: fwd.x * right.y - fwd.y * right.x,
    };
    const focal = FIELD.height * 0.92;
    const bank = -s.roll * (view === 'cockpit' ? 0.92 : 0.72);
    const cb = Math.cos(bank), sb = Math.sin(bank);
    const project = (x, y, z) => {
      const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      const cz = dx * fwd.x + dy * fwd.y + dz * fwd.z;
      if (cz < 6) return null;
      let sx = (dx * right.x + dy * right.y + dz * right.z) / cz * focal;
      let sy = -(dx * up.x + dy * up.y + dz * up.z) / cz * focal;
      const rx = sx * cb - sy * sb, ry = sx * sb + sy * cb;
      return { x: FIELD.width / 2 + rx, y: FIELD.height / 2 + ry, z: cz, scale: focal / cz };
    };
    return { cam, project, fwd };
  }

  draw(world, screen, view, best, frozen = false) {
    const ctx = this.ctx, s = world.state;
    const phase = PHASES[world.mission.phase];
    if (!frozen) this.time += 1 / 60;
    const { cam, project } = this.camera(world, view);

    this.sky(phase, s);
    this.clouds(phase, cam, project, s);
    this.terrain(phase, cam, project, s);
    this.objects(world, phase, cam, project);
    this.rings(world, phase, project);
    if (view === 'cockpit') this.cockpit(world, phase);
    else this.plane(s, phase);
    this.hud(world, phase, view, best);
    if (screen === SCREEN_TITLE) this.title(world, best);
    else if (screen === SCREEN_PAUSE) this.panel('PAUSED', ['P or Esc to resume · R to restart the sortie']);
    else if (screen === SCREEN_DONE) this.done(world, best);
    else if (screen === SCREEN_OVER) this.over(world);
  }

  sky(phase, s) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    g.addColorStop(0, phase.skyTop); g.addColorStop(0.52, phase.skyMid); g.addColorStop(0.78, phase.skyLow);
    ctx.fillStyle = g; ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Stars fade in at dusk, fixed to the sky dome so they swing with heading.
    if (phase.stars > 0) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 130; i++) {
        const az = hash2(i, 21) * TAU, el = 0.12 + hash2(i, 22) * 0.75;
        let rel = az - s.heading;
        while (rel > Math.PI) rel -= TAU; while (rel < -Math.PI) rel += TAU;
        if (Math.abs(rel) > 1.1) continue;
        ctx.globalAlpha = phase.stars * (0.35 + hash2(i, 23) * 0.65) * clamp(el * 1.6, 0, 1);
        ctx.fillRect(FIELD.width / 2 + rel * 640, FIELD.height * (0.46 - el * 0.5), 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    // The sun sits low in the west-northwest; its glow washes the horizon.
    let rel = -2.25 - s.heading;
    while (rel > Math.PI) rel -= TAU; while (rel < -Math.PI) rel += TAU;
    const sx = FIELD.width / 2 + rel * 660;
    const sy = FIELD.height * (0.52 - phase.sunEl - s.pitch * 0.35);
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 430);
    glow.addColorStop(0, 'rgba(255,236,190,0.95)');
    glow.addColorStop(0.12, 'rgba(255,190,110,0.55)');
    glow.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = phase.sun;
    ctx.beginPath(); ctx.arc(sx, sy, 27, 0, TAU); ctx.fill();
  }

  clouds(phase, cam, project, s) {
    const ctx = this.ctx;
    const cell = 900;
    const cx = Math.floor(cam.x / cell), cz = Math.floor(cam.z / cell);
    const puffs = [];
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const gx = cx + i, gz = cz + j;
      if (hash2(gx, gz * 3) < 0.42) continue;
      const x = gx * cell + hash2(gx, gz) * cell;
      const z = gz * cell + hash2(gz, gx) * cell;
      const y = 560 + hash2(gx * 7, gz) * 260;
      const p = project(x, y, z);
      if (p && p.z > 500) puffs.push({ p, seed: gx * 31 + gz, size: 150 + hash2(gx, gz * 9) * 190 });
    }
    puffs.sort((a, b) => b.p.z - a.p.z);
    for (const { p, seed, size } of puffs) {
      const w = size * p.scale, alpha = clamp(1.25 - p.z / 4200, 0.08, 0.52);
      for (let k = 0; k < 6; k++) {
        const ox = (hash2(seed, k) - 0.5) * w * 1.5;
        const oy = (hash2(k, seed) - 0.5) * w * 0.22;
        const r = w * (0.24 + hash2(seed + k, 4) * 0.22);
        ctx.fillStyle = phase.cloud + (alpha * 0.55) + ')';
        ctx.beginPath(); ctx.ellipse(p.x + ox, p.y + oy, r, r * 0.42, 0, 0, TAU); ctx.fill();
      }
    }
    void s;
  }

  terrain(phase, cam, project, s) {
    const ctx = this.ctx;
    const step = 112, half = 27;
    const ox = Math.round(cam.x / step) * step, oz = Math.round(cam.z / step) * step;
    const quads = [];
    const heights = new Map();
    const H = (x, z) => {
      const key = x + ',' + z;
      if (!heights.has(key)) heights.set(key, terrainHeight(x, z));
      return heights.get(key);
    };
    for (let i = -half; i < half; i++) for (let j = -half; j < half; j++) {
      const x = ox + i * step, z = oz + j * step;
      const cxm = x + step / 2, czm = z + step / 2;
      const dist = Math.hypot(cxm - cam.x, czm - cam.z);
      if (dist > 3400) continue;
      quads.push({ x, z, dist });
    }
    quads.sort((a, b) => b.dist - a.dist);
    for (const q of quads) {
      const corners = [
        [q.x, q.z], [q.x + step, q.z], [q.x + step, q.z + step], [q.x, q.z + step],
      ].map(([x, z]) => ({ x, z, h: H(x, z) }));
      const avgH = corners.reduce((a, c) => a + c.h, 0) / 4;
      const pts = corners.map((c) => project(c.x, Math.max(c.h, 0), c.z));
      if (pts.some((p) => !p)) continue;
      if (pts.every((p) => p.x < -80 || p.x > FIELD.width + 80 || p.y < -80 || p.y > FIELD.height + 80)) continue;
      let colour;
      if (avgH < 0.5) {
        // Sea: deep colour, sun glitter path and a slow sparkle.
        const glitter = Math.pow(Math.max(0, 1 - Math.abs(Math.atan2(q.x - s.x, q.z - s.z) + 2.25) / 0.5), 2);
        const sparkle = hash2(Math.floor(q.x / step), Math.floor(q.z / step)
          + Math.floor(this.time * 1.4)) > 0.93 ? 0.22 : 0;
        colour = mix(phase.sea, phase.seaHi, clamp(glitter * 0.55 + sparkle, 0, 0.8));
        colour = mix(colour, phase.sea, 0.25);
      } else {
        const slope = Math.max(...corners.map((c) => c.h)) - Math.min(...corners.map((c) => c.h));
        colour = groundColour(avgH, slope / step, phase);
        // Warm rim light on sun-facing high ground.
        if (avgH > 240) colour = mix(colour, [255, 170, 105], 0.22 * phase.ambient);
      }
      const fogT = clamp((q.dist - phase.fogNear) / (phase.fogFar - phase.fogNear), 0, 1);
      colour = mix(colour, phase.fog, fogT * 0.92);
      ctx.fillStyle = css(colour);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < 4; k++) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.stroke();
    }
  }

  /** Trees, village, lighthouse, runway, balloons, boats, pickups: distance-sorted billboards. */
  objects(world, phase, cam, project) {
    const ctx = this.ctx, s = world.state;
    const items = [];
    const add = (x, y, z, draw) => {
      const p = project(x, y, z);
      if (p && p.z < 3600) items.push({ p, draw });
    };
    // Pine trees scattered by hash wherever the ground is green and not too steep.
    const cell = 120;
    const gx0 = Math.floor((cam.x - 2100) / cell), gz0 = Math.floor((cam.z - 2100) / cell);
    for (let i = 0; i < 36; i++) for (let j = 0; j < 36; j++) {
      const gx = gx0 + i, gz = gz0 + j;
      if (hash2(gx, gz) < 0.55) continue;
      const x = gx * cell + hash2(gx, gz * 5) * cell;
      const z = gz * cell + hash2(gz, gx * 5) * cell;
      const h = terrainHeight(x, z);
      if (h < 8 || h > 230 || onRunway(x, z, 90)) continue;
      add(x, h, z, (p) => {
        const w = 15 * p.scale, hh = 46 * p.scale;
        if (hh < 3) return;
        ctx.fillStyle = css(mix([24, 74, 44], phase.fog, clamp(p.z / 4200, 0, 0.85)));
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - hh); ctx.lineTo(p.x - w, p.y); ctx.lineTo(p.x + w, p.y);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = css(mix([34, 96, 54], phase.fog, clamp(p.z / 4200, 0, 0.85)));
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - hh * 1.22); ctx.lineTo(p.x - w * 0.68, p.y - hh * 0.42);
        ctx.lineTo(p.x + w * 0.68, p.y - hh * 0.42); ctx.closePath(); ctx.fill();
      });
    }
    // Village houses beside Ember Strip, windows lit as the light fades.
    for (let i = 0; i < 16; i++) {
      const x = RUNWAY.x + 190 + (i % 4) * 95 + hash2(i, 1) * 30;
      const z = RUNWAY.z - 260 + Math.floor(i / 4) * 150 + hash2(i, 2) * 40;
      const h = terrainHeight(x, z);
      add(x, h, z, (p) => {
        const w = 34 * p.scale, hh = 22 * p.scale;
        if (hh < 2.5) return;
        ctx.fillStyle = '#e8dcc4'; ctx.fillRect(p.x - w / 2, p.y - hh, w, hh);
        ctx.fillStyle = '#a34a3a';
        ctx.beginPath(); ctx.moveTo(p.x - w * 0.62, p.y - hh); ctx.lineTo(p.x, p.y - hh * 1.7);
        ctx.lineTo(p.x + w * 0.62, p.y - hh); ctx.closePath(); ctx.fill();
        ctx.fillStyle = phase.ambient < 0.85 ? '#ffd97a' : '#5a6a7a';
        ctx.fillRect(p.x - w * 0.28, p.y - hh * 0.62, w * 0.18, hh * 0.3);
        ctx.fillRect(p.x + w * 0.12, p.y - hh * 0.62, w * 0.18, hh * 0.3);
      });
    }
    // Lighthouse on Gull Rock, sweeping its beam at dusk.
    const lh = ISLANDS[2], lhY = Math.max(terrainHeight(lh.x, lh.z), 60);
    add(lh.x, lhY, lh.z, (p) => {
      const w = 17 * p.scale, hh = 120 * p.scale;
      if (hh < 4) return;
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = k % 2 ? '#c8402f' : '#f4ead8';
        const y0 = p.y - hh * (k + 1) / 4, y1 = p.y - hh * k / 4;
        const w0 = w * (1 - k * 0.1), w1 = w * (1 - (k + 1) * 0.1);
        ctx.beginPath(); ctx.moveTo(p.x - w1, y0); ctx.lineTo(p.x + w1, y0);
        ctx.lineTo(p.x + w0, y1); ctx.lineTo(p.x - w0, y1); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#2c3440'; ctx.fillRect(p.x - w * 0.7, p.y - hh * 1.14, w * 1.4, hh * 0.14);
      if (phase.ambient < 0.9) {
        const beam = Math.sin(this.time * 0.7) * 0.9;
        const grad = ctx.createRadialGradient(p.x, p.y - hh * 1.07, 2, p.x, p.y - hh * 1.07, hh * 3.4);
        grad.addColorStop(0, 'rgba(255,240,180,0.75)'); grad.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.moveTo(p.x, p.y - hh * 1.07);
        ctx.lineTo(p.x + Math.cos(beam) * hh * 3.4, p.y - hh * 1.07 + Math.sin(beam) * hh * 0.8 - hh * 0.3);
        ctx.lineTo(p.x + Math.cos(beam) * hh * 3.4, p.y - hh * 1.07 + Math.sin(beam) * hh * 0.8 + hh * 0.3);
        ctx.closePath(); ctx.fill();
      }
    });
    // Boats riding the swell between the islands.
    for (let i = 0; i < 6; i++) {
      const x = Math.sin(i * 2.4 + 1) * 1900, z = -2400 + i * 950;
      if (terrainHeight(x, z) > -4) continue;
      add(x, 2 + Math.sin(this.time * 1.3 + i) * 1.6, z, (p) => {
        const w = 44 * p.scale;
        if (w < 3) return;
        ctx.fillStyle = '#7a4a32';
        ctx.beginPath(); ctx.moveTo(p.x - w, p.y); ctx.lineTo(p.x + w, p.y);
        ctx.lineTo(p.x + w * 0.7, p.y + w * 0.28); ctx.lineTo(p.x - w * 0.7, p.y + w * 0.28);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#3a2c22'; ctx.lineWidth = Math.max(1, w * 0.05);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - w * 1.15); ctx.stroke();
        ctx.fillStyle = 'rgba(250,244,226,0.95)';
        ctx.beginPath(); ctx.moveTo(p.x, p.y - w * 1.12); ctx.lineTo(p.x + w * 0.72, p.y - w * 0.12);
        ctx.lineTo(p.x, p.y - w * 0.12); ctx.closePath(); ctx.fill();
      });
    }
    // Hot-air balloons: soft obstacles with striped envelopes.
    const balloonCols = [['#e5534b', '#f6e3c5'], ['#2f7fc4', '#f6e3c5'], ['#e8a13a', '#7a3a6e'],
      ['#3aa06e', '#f6e3c5'], ['#c44a7a', '#f2c94c'], ['#5a6ee0', '#f6e3c5'], ['#e06a3a', '#2f5a6e']];
    for (const b of world.balloons) {
      if (b.hit) continue;
      const bob = Math.sin(this.time * 0.6 + b.hue * 2) * 7;
      add(b.x, b.y + bob, b.z, (p) => {
        const r = 30 * p.scale;
        if (r < 2.5) return;
        const [c1, c2] = balloonCols[b.hue % balloonCols.length];
        for (let k = -2; k <= 2; k++) {
          ctx.fillStyle = k % 2 ? c1 : c2;
          ctx.beginPath();
          ctx.ellipse(p.x + k * r * 0.36, p.y, r * 0.34, r * 1.08, 0, 0, TAU); ctx.fill();
        }
        ctx.strokeStyle = 'rgba(60,44,32,0.8)'; ctx.lineWidth = Math.max(1, r * 0.05);
        ctx.beginPath();
        ctx.moveTo(p.x - r * 0.5, p.y + r * 0.85); ctx.lineTo(p.x - r * 0.22, p.y + r * 1.5);
        ctx.moveTo(p.x + r * 0.5, p.y + r * 0.85); ctx.lineTo(p.x + r * 0.22, p.y + r * 1.5);
        ctx.stroke();
        ctx.fillStyle = '#8a5a36'; ctx.fillRect(p.x - r * 0.26, p.y + r * 1.48, r * 0.52, r * 0.4);
      });
    }
    // Fuel canisters bobbing beside the course.
    for (const pk of world.pickups) {
      if (pk.taken) continue;
      add(pk.x, pk.y + Math.sin(this.time * 2 + pk.id) * 4, pk.z, (p) => {
        const w = 17 * p.scale;
        if (w < 2) return;
        const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, w * 2.6);
        glow.addColorStop(0, 'rgba(255,210,90,0.65)'); glow.addColorStop(1, 'rgba(255,210,90,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, w * 2.6, 0, TAU); ctx.fill();
        ctx.fillStyle = '#d8433a'; ctx.fillRect(p.x - w * 0.55, p.y - w * 0.75, w * 1.1, w * 1.5);
        ctx.fillStyle = '#f6e3c5'; ctx.fillRect(p.x - w * 0.55, p.y - w * 0.2, w * 1.1, w * 0.42);
        ctx.fillStyle = '#8a2a24'; ctx.fillRect(p.x - w * 0.2, p.y - w * 1.0, w * 0.4, w * 0.28);
      });
    }
    items.sort((a, b) => b.p.z - a.p.z);
    for (const it of items) it.draw(it.p);
    this.runway(world, phase, project);
    void s;
  }

  runway(world, phase, project) {
    const ctx = this.ctx;
    const fx = Math.sin(RUNWAY.heading), fz = Math.cos(RUNWAY.heading);
    const rx = fz, rz = -fx, L = RUNWAY.length / 2, W = RUNWAY.width / 2;
    const corner = (a, b) => project(RUNWAY.x + fx * a + rx * b, RUNWAY.elev + 1, RUNWAY.z + fz * a + rz * b);
    const quad = [corner(-L, -W), corner(-L, W), corner(L, W), corner(L, -W)];
    if (quad.some((p) => !p)) return;
    const poly = (pts, fill) => {
      ctx.fillStyle = fill; ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath(); ctx.fill();
    };
    poly(quad, '#3c4148');
    // Threshold bars, centreline dashes and edge lines.
    for (let i = -3; i <= 3; i++) {
      const a = corner(-L + 26, i * 8 - 2.4), b = corner(-L + 86, i * 8 - 2.4);
      const c = corner(-L + 86, i * 8 + 2.4), d = corner(-L + 26, i * 8 + 2.4);
      if (a && b && c && d) poly([a, b, c, d], '#f2ead8');
    }
    for (let a = -L + 130; a < L - 60; a += 92) {
      const p1 = corner(a, -2), p2 = corner(a + 48, -2), p3 = corner(a + 48, 2), p4 = corner(a, 2);
      if (p1 && p2 && p3 && p4) poly([p1, p2, p3, p4], '#f2c94c');
    }
    for (const side of [-W + 3, W - 3]) {
      const p1 = corner(-L, side - 1.4), p2 = corner(L, side - 1.4);
      const p3 = corner(L, side + 1.4), p4 = corner(-L, side + 1.4);
      if (p1 && p2 && p3 && p4) poly([p1, p2, p3, p4], 'rgba(242,234,216,0.85)');
    }
    // Flare pots and approach lights, brightest on the night post.
    const lit = phase.ambient < 0.9 || world.state.phase === 'land';
    for (let a = -L; a <= L; a += 95) for (const side of [-W - 7, W + 7]) {
      const p = corner(a, side);
      if (!p) continue;
      const r = Math.max(1.6, 3.4 * p.scale);
      if (lit) {
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 5);
        glow.addColorStop(0, 'rgba(255,190,90,0.85)'); glow.addColorStop(1, 'rgba(255,190,90,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, r * 5, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = '#ffcf7a'; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    }
    // PAPI lights beside the threshold: two white, two red when on glidepath.
    const s = world.state;
    const glide = clamp((s.y - RUNWAY.elev) / Math.max(1, Math.hypot(s.x - RUNWAY.x, s.z - RUNWAY.z)), 0, 0.3);
    for (let i = 0; i < 4; i++) {
      const p = corner(-L + 120, -W - 26 - i * 13);
      if (!p) continue;
      ctx.fillStyle = glide > 0.055 + i * 0.02 ? '#ffffff' : '#ff4a3a';
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.8, 3 * p.scale), 0, TAU); ctx.fill();
    }
  }

  rings(world, phase, project) {
    const ctx = this.ctx, s = world.state;
    const ordered = world.rings.map((r, i) => ({ r, i }))
      .filter(({ r }) => !r.done)
      .sort((a, b) => Math.hypot(b.r.x - s.x, b.r.z - s.z) - Math.hypot(a.r.x - s.x, a.r.z - s.z));
    for (const { r, i } of ordered) {
      const active = i === s.ringIndex && s.phase === 'fly';
      const rx = Math.cos(r.heading), rz = -Math.sin(r.heading);
      const pts = [];
      for (let k = 0; k <= 36; k++) {
        const a = k / 36 * TAU;
        const p = project(r.x + rx * Math.cos(a) * r.radius,
          r.y + Math.sin(a) * r.radius, r.z + rz * Math.cos(a) * r.radius);
        if (!p) { pts.length = 0; break; }
        pts.push(p);
      }
      if (!pts.length) continue;
      const centre = project(r.x, r.y, r.z);
      const width = clamp(4.6 * (centre ? centre.scale : 1), 1.6, 15);
      const pulse = active ? 0.75 + Math.sin(this.time * 4) * 0.25 : 0.4;
      ctx.lineJoin = 'round';
      for (const [w, style] of [[width * 3.1, `rgba(255,170,60,${0.20 * pulse})`],
        [width * 1.7, `rgba(255,196,80,${0.55 * pulse})`],
        [width, active ? '#ffe9a8' : 'rgba(255,220,150,0.75)']]) {
        ctx.strokeStyle = style; ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
        ctx.stroke();
      }
      // Lanterns strung around the active ring.
      if (active) {
        for (let k = 0; k < 12; k++) {
          const p = pts[k * 3];
          const r2 = clamp(4.4 * p.scale, 1.6, 8);
          ctx.fillStyle = k % 2 ? '#ff9a4a' : '#ffd97a';
          ctx.beginPath(); ctx.arc(p.x, p.y, r2, 0, TAU); ctx.fill();
        }
      }
      void phase;
    }
  }

  /** The courier plane in chase view: banked, prop blur, contrails, lit nav lights. */
  plane(s, phase) {
    const ctx = this.ctx;
    const cx = FIELD.width / 2, cy = FIELD.height * 0.60 + s.pitch * 46;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(s.roll * 0.82);
    const bob = Math.sin(this.time * 7) * 1.6;
    ctx.translate(0, bob);
    // Contrails streaming from the wingtips at speed.
    if (s.speed > 52) {
      for (const side of [-1, 1]) {
        const grad = ctx.createLinearGradient(side * 150, 6, side * 205, 130);
        grad.addColorStop(0, 'rgba(255,255,255,0.5)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = grad; ctx.lineWidth = 5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(side * 150, 6);
        ctx.quadraticCurveTo(side * 182, 66, side * 205, 138); ctx.stroke();
      }
    }
    // Main wing with sunset-lit top surface and cream tips.
    const wing = ctx.createLinearGradient(-168, 0, 168, 0);
    wing.addColorStop(0, '#8a3a34'); wing.addColorStop(0.5, '#c8503f'); wing.addColorStop(1, '#8a3a34');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.moveTo(-172, 14); ctx.lineTo(-58, -8); ctx.lineTo(58, -8); ctx.lineTo(172, 14);
    ctx.lineTo(158, 30); ctx.lineTo(52, 14); ctx.lineTo(-52, 14); ctx.lineTo(-158, 30);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f6e3c5';
    ctx.beginPath(); ctx.moveTo(-172, 14); ctx.lineTo(-128, 2); ctx.lineTo(-122, 20); ctx.lineTo(-158, 30); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(172, 14); ctx.lineTo(128, 2); ctx.lineTo(122, 20); ctx.lineTo(158, 30); ctx.closePath(); ctx.fill();
    // Tailplane and fin.
    ctx.fillStyle = '#a83f34';
    ctx.beginPath(); ctx.moveTo(-64, 74); ctx.lineTo(0, 62); ctx.lineTo(64, 74);
    ctx.lineTo(56, 86); ctx.lineTo(-56, 86); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c8503f';
    ctx.beginPath(); ctx.moveTo(-7, 84); ctx.lineTo(0, 34); ctx.lineTo(10, 84); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f6e3c5';
    ctx.beginPath(); ctx.moveTo(-4, 58); ctx.lineTo(1, 40); ctx.lineTo(6, 58); ctx.closePath(); ctx.fill();
    // Fuselage, spine highlight and mail stripe.
    const body = ctx.createLinearGradient(0, -58, 0, 92);
    body.addColorStop(0, '#e0664f'); body.addColorStop(0.55, '#c8503f'); body.addColorStop(1, '#8a3a34');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.bezierCurveTo(24, -52, 27, -18, 21, 22);
    ctx.bezierCurveTo(16, 58, 9, 82, 0, 92);
    ctx.bezierCurveTo(-9, 82, -16, 58, -21, 22);
    ctx.bezierCurveTo(-27, -18, -24, -52, 0, -64);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,214,170,0.75)';
    ctx.beginPath(); ctx.ellipse(-6, -6, 5, 52, 0.06, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f2c94c'; ctx.fillRect(-20, 30, 40, 7);
    // Canopy glass with sky reflection, pilot silhouette.
    const glass = ctx.createLinearGradient(0, -46, 0, 2);
    glass.addColorStop(0, '#bfe6f2'); glass.addColorStop(0.6, '#4a7a96'); glass.addColorStop(1, '#2c4a5e');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(0, -20, 11.5, 21, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(40,30,26,0.85)';
    ctx.beginPath(); ctx.arc(0, -14, 5.6, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath(); ctx.ellipse(-4.5, -30, 3, 8, 0.35, 0, TAU); ctx.fill();
    // Propeller blur disc and spinner.
    ctx.fillStyle = 'rgba(30,26,24,0.20)';
    ctx.beginPath(); ctx.ellipse(0, -66, 56, 13, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,220,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, -66, 56, 13, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#f6e3c5';
    ctx.beginPath(); ctx.ellipse(0, -66, 9, 7, 0, 0, TAU); ctx.fill();
    // Nav lights: red port, green starboard, white tail strobe.
    const blink = Math.sin(this.time * 6) > 0.55;
    for (const [x, y, c] of [[-168, 18, '#ff4a3a'], [168, 18, '#3aff7a']]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, 17);
      g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 17, 0, TAU); ctx.fill();
    }
    if (blink) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 90, 4.5, 0, TAU); ctx.fill();
    }
    if (phase.ambient < 0.85) { // landing light cone at dusk
      const g = ctx.createLinearGradient(0, -60, 0, -240);
      g.addColorStop(0, 'rgba(255,240,190,0.30)'); g.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-14, -58); ctx.lineTo(14, -58);
      ctx.lineTo(120, -250); ctx.lineTo(-120, -250); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  /** Lit instrument cockpit: glareshield, six gauges, artificial horizon, nose and prop. */
  cockpit(world, phase) {
    const ctx = this.ctx, s = world.state;
    // Nose and propeller arc.
    ctx.fillStyle = '#a83f34';
    ctx.beginPath();
    ctx.moveTo(FIELD.width / 2 - 120, FIELD.height);
    ctx.quadraticCurveTo(FIELD.width / 2, FIELD.height * 0.66, FIELD.width / 2 + 120, FIELD.height);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,26,24,0.28)'; ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(FIELD.width / 2, FIELD.height * 0.72, 150, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
    // Windshield pillars.
    ctx.fillStyle = '#23272e';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(FIELD.width / 2 + side * 470, 0);
      ctx.lineTo(FIELD.width / 2 + side * 560, 0);
      ctx.lineTo(FIELD.width / 2 + side * 640, FIELD.height);
      ctx.lineTo(FIELD.width / 2 + side * 520, FIELD.height);
      ctx.closePath(); ctx.fill();
    }
    // Instrument panel.
    const py = FIELD.height - 196;
    const panel = ctx.createLinearGradient(0, py, 0, FIELD.height);
    panel.addColorStop(0, '#333a44'); panel.addColorStop(1, '#171b21');
    ctx.fillStyle = panel;
    ctx.beginPath();
    ctx.moveTo(120, FIELD.height); ctx.lineTo(190, py + 26);
    ctx.quadraticCurveTo(FIELD.width / 2, py - 34, FIELD.width - 190, py + 26);
    ctx.lineTo(FIELD.width - 120, FIELD.height); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,200,130,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    const gauge = (x, y, r, label, value, frac, colour = '#ffd97a') => {
      ctx.fillStyle = '#10141a'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(240,230,210,0.75)'; ctx.lineWidth = 2; ctx.stroke();
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
        ctx.strokeStyle = 'rgba(240,230,210,0.6)'; ctx.lineWidth = i % 5 ? 1 : 2.4;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
        ctx.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95); ctx.stroke();
      }
      const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
      ctx.strokeStyle = colour; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78); ctx.stroke();
      ctx.fillStyle = '#f6e3c5'; ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(246,227,197,0.9)'; ctx.font = `600 11px ${FONT}`;
      ctx.textAlign = 'center'; ctx.fillText(label, x, y + r * 0.58);
      ctx.font = `700 15px ${FONT}`; ctx.fillText(value, x, y + r * 0.34);
    };
    const cy = py + 92;
    gauge(330, cy, 62, 'AIRSPEED kt', String(Math.round(s.speed * 1.94)), s.speed / 120);
    gauge(950, cy, 62, 'ALTITUDE ft', String(Math.round(Math.max(0, s.y) * 3.28)), s.y / 1100);
    gauge(475, cy + 6, 46, 'FUEL', Math.round(s.fuel) + '%', s.fuel / 100,
      s.fuel < 22 ? '#ff6a5a' : '#ffd97a');
    gauge(805, cy + 6, 46, 'HULL', Math.round(s.hull) + '%', s.hull / 100,
      s.hull < 35 ? '#ff6a5a' : '#9fe8a8');
    // Artificial horizon in the middle.
    const hx = FIELD.width / 2, hy = cy, hr = 70;
    ctx.save();
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.clip();
    ctx.translate(hx, hy); ctx.rotate(s.roll); ctx.translate(0, s.pitch * 90);
    ctx.fillStyle = '#3a7ab8'; ctx.fillRect(-hr * 1.6, -hr * 1.6, hr * 3.2, hr * 1.6);
    ctx.fillStyle = '#8a5a36'; ctx.fillRect(-hr * 1.6, 0, hr * 3.2, hr * 1.6);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-hr * 1.6, -1.5, hr * 3.2, 3);
    ctx.restore();
    ctx.strokeStyle = 'rgba(240,230,210,0.8)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ffd97a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx - 44, hy); ctx.lineTo(hx - 14, hy); ctx.lineTo(hx, hy + 10);
    ctx.lineTo(hx + 14, hy); ctx.lineTo(hx + 44, hy); ctx.stroke();
    ctx.fillStyle = 'rgba(246,227,197,0.9)'; ctx.font = `600 11px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('ATTITUDE', hx, hy + hr + 18);
    void phase;
  }

  hud(world, phase, view, best) {
    const ctx = this.ctx, s = world.state;
    ctx.textAlign = 'center';
    // Compass tape across the top.
    const headingDeg = ((s.heading * 180 / Math.PI) % 360 + 360) % 360;
    ctx.fillStyle = 'rgba(16,20,28,0.55)';
    roundRect(ctx, FIELD.width / 2 - 230, 14, 460, 44, 10); ctx.fill();
    ctx.font = `700 17px ${FONT}`;
    for (let tick = Math.floor((headingDeg - 62) / 10) * 10; tick <= headingDeg + 62; tick += 10) {
      const deg = ((tick % 360) + 360) % 360;
      const x = FIELD.width / 2 + (tick - headingDeg) * 3.4;
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W'
        : String(deg / 10).padStart(2, '0');
      ctx.fillStyle = deg % 90 === 0 ? '#ffd97a' : 'rgba(240,238,230,0.85)';
      ctx.fillText(label, x, 43);
    }
    ctx.fillStyle = '#ffcf7a';
    ctx.beginPath(); ctx.moveTo(FIELD.width / 2 - 7, 58); ctx.lineTo(FIELD.width / 2 + 7, 58);
    ctx.lineTo(FIELD.width / 2, 68); ctx.closePath(); ctx.fill();
    ctx.font = `800 20px ${FONT}`; ctx.fillStyle = '#ffffff';
    ctx.fillText(String(Math.round(headingDeg)).padStart(3, '0') + '°', FIELD.width / 2, 92);

    // Mission card, top left.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(16,20,28,0.55)';
    roundRect(ctx, 18, 14, 300, 108, 12); ctx.fill();
    ctx.fillStyle = '#ffd97a'; ctx.font = `800 19px ${FONT}`;
    ctx.fillText(world.mission.short, 34, 44);
    ctx.fillStyle = '#ffffff'; ctx.font = `700 24px ${FONT}`;
    const ringText = s.phase === 'land' ? 'LAND ON EMBER STRIP'
      : `RING ${Math.min(s.ringIndex + 1, world.rings.length)} / ${world.rings.length}`;
    ctx.fillText(ringText, 34, 76);
    ctx.font = `600 16px ${FONT}`; ctx.fillStyle = 'rgba(240,238,230,0.85)';
    const mm = String(Math.floor(s.time / 60)), ss = String(Math.floor(s.time % 60)).padStart(2, '0');
    ctx.fillText(`SCORE ${s.score.toLocaleString('en-US')}   TIME ${mm}:${ss}   BEST ${best.toLocaleString('en-US')}`, 34, 104);

    // Speed / altitude / fuel / hull, top right.
    ctx.fillStyle = 'rgba(16,20,28,0.55)';
    roundRect(ctx, FIELD.width - 318, 14, 300, 108, 12); ctx.fill();
    ctx.font = `800 21px ${FONT}`; ctx.fillStyle = '#ffffff';
    ctx.fillText(`SPD ${Math.round(s.speed * 1.94)} kt`, FIELD.width - 300, 46);
    ctx.fillText(`ALT ${Math.round(Math.max(0, s.y) * 3.28)} ft`, FIELD.width - 300, 74);
    const bar = (y, frac, colour, label) => {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      roundRect(ctx, FIELD.width - 226, y - 11, 176, 12, 6); ctx.fill();
      ctx.fillStyle = colour;
      if (frac > 0.01) { roundRect(ctx, FIELD.width - 226, y - 11, 176 * clamp(frac, 0, 1), 12, 6); ctx.fill(); }
      ctx.fillStyle = 'rgba(240,238,230,0.9)'; ctx.font = `700 13px ${FONT}`;
      ctx.fillText(label, FIELD.width - 300, y);
    };
    bar(96, s.fuel / 100, s.fuel < 22 ? '#ff6a5a' : '#f2c94c', 'FUEL');
    bar(116, s.hull / 100, s.hull < 35 ? '#ff6a5a' : '#7ad88a', 'HULL');

    // Target marker with distance, clamped to the screen edge when off-view.
    const target = world.target;
    if (target && s.phase !== 'done' && s.phase !== 'crashed') {
      const { project } = this.camera(world, view);
      const p = project(target.x, target.y, target.z);
      const dist = Math.hypot(target.x - s.x, target.y - s.y, target.z - s.z);
      let mx, my;
      if (p && p.x > 30 && p.x < FIELD.width - 30 && p.y > 30 && p.y < FIELD.height - 30) {
        mx = p.x; my = p.y;
      } else {
        const bearing = Math.atan2(target.x - s.x, target.z - s.z) - s.heading;
        mx = clamp(FIELD.width / 2 + Math.sin(bearing) * 520, 56, FIELD.width - 56);
        my = clamp(FIELD.height / 2 - Math.cos(bearing) * 210 - (target.y - s.y) * 0.24, 120, FIELD.height - 120);
      }
      ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(mx, my - 17); ctx.lineTo(mx + 13, my); ctx.lineTo(mx, my + 17); ctx.lineTo(mx - 13, my);
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = '#ffe9a8'; ctx.font = `800 16px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText((target.runway ? 'EMBER STRIP ' : '') + Math.round(dist) + ' m', mx, my - 26);
    }

    this.minimap(world);
    // Centre message, stall and low-fuel warnings.
    if (s.messageT > 0 && s.message) {
      ctx.globalAlpha = clamp(s.messageT, 0, 1);
      ctx.font = `800 30px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(20,16,10,0.55)';
      const w = ctx.measureText(s.message).width + 44;
      roundRect(ctx, FIELD.width / 2 - w / 2, 118, w, 48, 12); ctx.fill();
      ctx.fillStyle = '#ffe9a8'; ctx.fillText(s.message, FIELD.width / 2, 151);
      ctx.globalAlpha = 1;
    }
    const warnings = [];
    if (s.stall) warnings.push('STALL — NOSE DOWN, ADD POWER');
    if (s.fuel <= 0) warnings.push('ENGINE OUT — GLIDING');
    else if (s.fuel < 18) warnings.push('LOW FUEL — FIND A CANISTER');
    if (s.hull < 35 && s.phase !== 'crashed') warnings.push('HULL CRITICAL');
    ctx.font = `800 21px ${FONT}`; ctx.textAlign = 'center';
    warnings.forEach((w, i) => {
      if (Math.sin(this.time * 7) > -0.4) {
        ctx.fillStyle = '#ff7a66';
        ctx.fillText('⚠ ' + w, FIELD.width / 2, FIELD.height - 118 - i * 30);
      }
    });
    // Controls reminder, bottom left; view and throttle, bottom right.
    ctx.textAlign = 'left'; ctx.font = `600 14.5px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.fillText('Mouse / ←→↑↓ steer · W/S throttle · Shift boost · C camera · P pause', 20, FIELD.height - 18);
    ctx.textAlign = 'right';
    ctx.fillText(`${view === 'cockpit' ? 'COCKPIT' : 'CHASE'} · THR ${Math.round(s.throttle * 100)}%${s.boost ? ' · BOOST' : ''}`,
      FIELD.width - 20, FIELD.height - 18);
    void phase;
  }

  minimap(world) {
    const ctx = this.ctx, s = world.state;
    const cx = FIELD.width - 104, cy = FIELD.height - 118, r = 82, scale = r / 3600;
    ctx.fillStyle = 'rgba(14,34,52,0.72)';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,122,0.65)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, TAU); ctx.clip();
    for (const isle of ISLANDS) {
      ctx.fillStyle = 'rgba(120,190,110,0.85)';
      ctx.beginPath();
      ctx.ellipse(cx + (isle.x - s.x) * scale, cy - (isle.z - s.z) * scale,
        isle.r * scale * 0.72, isle.r * scale * 0.72, 0, 0, TAU); ctx.fill();
    }
    // Runway tick and remaining rings.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx + (RUNWAY.x - s.x) * scale - 2, cy - (RUNWAY.z - s.z) * scale - 8, 4, 16);
    world.rings.forEach((ring, i) => {
      if (ring.done) return;
      ctx.fillStyle = i === s.ringIndex ? '#ffe9a8' : 'rgba(255,200,90,0.55)';
      ctx.beginPath();
      ctx.arc(cx + (ring.x - s.x) * scale, cy - (ring.z - s.z) * scale, i === s.ringIndex ? 5 : 3.4, 0, TAU);
      ctx.fill();
    });
    ctx.restore();
    // Own ship arrow, rotated to heading (north up).
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(s.heading);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = `700 12px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - r - 6);
  }

  title(world, best) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(12,14,26,0.34)'; ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.font = `900 92px ${FONT}`;
    const g = ctx.createLinearGradient(0, 90, 0, 210);
    g.addColorStop(0, '#fff3d0'); g.addColorStop(0.55, '#ffb36b'); g.addColorStop(1, '#ff7e47');
    ctx.fillStyle = 'rgba(40,18,8,0.65)'; ctx.fillText('EMBERWING', FIELD.width / 2 + 4, 176);
    ctx.fillStyle = g; ctx.fillText('EMBERWING', FIELD.width / 2, 172);
    ctx.font = `700 27px ${FONT}`; ctx.fillStyle = '#ffe9c8';
    ctx.fillText('S U N S E T   A R C H I P E L A G O   C O U R I E R', FIELD.width / 2, 216);
    ctx.font = `600 19px ${FONT}`; ctx.fillStyle = 'rgba(255,246,230,0.92)';
    const brief = world.mission.name + ' — ' + world.mission.brief;
    const mid = brief.lastIndexOf(' ', Math.floor(brief.length / 2));
    ctx.fillText(brief.slice(0, mid), FIELD.width / 2, 254);
    ctx.fillText(brief.slice(mid + 1), FIELD.width / 2, 280);
    // Sortie select cards.
    const names = ['1 · DAWN MAIL', '2 · CANYON RESCUE', '3 · EMBER NIGHT'];
    names.forEach((n, i) => {
      const x = FIELD.width / 2 - 330 + i * 226;
      ctx.fillStyle = i === world.missionIndex ? 'rgba(255,170,80,0.88)' : 'rgba(16,20,28,0.62)';
      roundRect(ctx, x, 306, 208, 52, 12); ctx.fill();
      ctx.fillStyle = i === world.missionIndex ? '#2c1a0c' : '#f6e3c5';
      ctx.font = `800 18px ${FONT}`; ctx.fillText(n, x + 104, 339);
    });
    ctx.font = `800 26px ${FONT}`; ctx.fillStyle = '#ffffff';
    if (Math.sin(this.time * 3.4) > -0.55) ctx.fillText('PRESS ENTER OR CLICK TO FLY', FIELD.width / 2, 420);
    ctx.font = `600 18px ${FONT}`; ctx.fillStyle = 'rgba(255,246,230,0.9)';
    ctx.fillText('Steer with mouse or arrow keys · W/S throttle · Shift boost · C cockpit/chase', FIELD.width / 2, 462);
    ctx.fillText('Thread every golden ring, sip fuel from red canisters, then land on Ember Strip.', FIELD.width / 2, 492);
    if (best > 0) ctx.fillText('Best score ' + best.toLocaleString('en-US'), FIELD.width / 2, 532);
  }

  panel(heading, lines) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(12,14,26,0.5)'; ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.font = `900 64px ${FONT}`; ctx.fillStyle = '#ffe9c8';
    ctx.fillText(heading, FIELD.width / 2, 300);
    ctx.font = `600 21px ${FONT}`; ctx.fillStyle = '#ffffff';
    lines.forEach((line, i) => ctx.fillText(line, FIELD.width / 2, 356 + i * 34));
  }

  done(world, best) {
    const s = world.state;
    const mm = String(Math.floor(s.time / 60)), ss = String(Math.floor(s.time % 60)).padStart(2, '0');
    this.panel('DELIVERY COMPLETE', [
      `${world.mission.name} · landing grade ${s.grade} · time ${mm}:${ss}`,
      `Score ${s.score.toLocaleString('en-US')} · hull ${Math.round(s.hull)}% · fuel ${Math.round(s.fuel)}% · best ${best.toLocaleString('en-US')}`,
      world.missionIndex < 2 ? 'Enter: next sortie · R: fly this one again · 1/2/3: pick a sortie'
        : 'You cleared the archipelago. Enter or R: fly the night post again · 1/2/3: pick a sortie',
    ]);
    const ctx = this.ctx;
    ctx.font = `900 120px ${FONT}`; ctx.fillStyle = '#ffd97a'; ctx.textAlign = 'center';
    ctx.fillText(s.grade, FIELD.width / 2, 215);
  }

  over(world) {
    const s = world.state;
    this.panel('SORTIE LOST', [
      s.message || 'The mail did not get through this time.',
      `Rings ${s.ringIndex} / ${world.rings.length} · score ${s.score.toLocaleString('en-US')}`,
      'Enter or R: try again · 1/2/3: pick another sortie',
    ]);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
