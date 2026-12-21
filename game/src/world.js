// The world: deterministic archipelago terrain, the three sorties' ring courses, flight
// physics (throttle, pitch, banked turns, stall, wind gusts, fuel, hull), pickups, obstacles
// and the graded runway landing. Pure logic, no DOM: the renderer only reads state.

import { ISLANDS, MISSIONS, PLANE, RUNWAY, SCORE } from './config.js';

export const EVENT_RING = 1, EVENT_PICKUP = 2, EVENT_HIT = 4, EVENT_LANDED = 8,
  EVENT_CRASH = 16, EVENT_STALL = 32, EVENT_FUEL = 64;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** Deterministic hash noise in [0,1) for a lattice point. */
export function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(lerp(hash2(xi, zi), hash2(xi + 1, zi), u),
    lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), v);
}
function fbm(x, z) {
  return noise(x, z) * 0.55 + noise(x * 2.13 + 7, z * 2.13 + 3) * 0.28
    + noise(x * 4.7 + 13, z * 4.7 + 9) * 0.17;
}

/**
 * Terrain height in metres at (x,z). Island cones with ridged fractal detail, mesa plateaus
 * flattened on top, atoll rims, and a graded flat around the home runway. Below 0 is seabed.
 */
export function terrainHeight(x, z) {
  let h = -46 + fbm(x / 1400, z / 1400) * 26;
  for (const isle of ISLANDS) {
    const dx = x - isle.x, dz = z - isle.z;
    const d = Math.sqrt(dx * dx + dz * dz) / isle.r;
    if (d > 1.35) continue;
    const fall = Math.max(0, 1 - d * d);
    let cone = Math.pow(fall, 1.35) * isle.peak * 0.84;
    if (isle.kind === 'mesa') cone = Math.min(cone, isle.peak * 0.82) + fall * 40;
    if (isle.kind === 'atoll') cone *= 0.35 + 0.65 * Math.abs(d - 0.55) * 1.8;
    const ridge = 1 - Math.abs(fbm(x / 620 + isle.x, z / 620 + isle.z) * 2 - 1);
    cone *= 0.72 + ridge * 0.5;
    cone += (fbm(x / 210, z / 210) - 0.5) * 64 * fall;
    h = Math.max(h, cone - 18);
  }
  // Grade the airfield flat so the runway sits on a believable plateau.
  const rd = Math.hypot((x - RUNWAY.x) / 0.62, z - RUNWAY.z);
  if (rd < 1500) {
    const t = clamp((1500 - rd) / 900, 0, 1);
    h = lerp(h, RUNWAY.elev - 2, t * t * (3 - 2 * t));
  }
  return h;
}

/** Is (x,z) on the runway strip (with a margin)? Returns along-track offset or null. */
export function onRunway(x, z, margin = 0) {
  const dx = x - RUNWAY.x, dz = z - RUNWAY.z;
  const along = dx * Math.sin(RUNWAY.heading) + dz * Math.cos(RUNWAY.heading);
  const across = dx * Math.cos(RUNWAY.heading) - dz * Math.sin(RUNWAY.heading);
  if (Math.abs(along) <= RUNWAY.length / 2 + margin && Math.abs(across) <= RUNWAY.width / 2 + margin) {
    return { along, across };
  }
  return null;
}

/** Build a sortie's ring course by walking its route polyline at even arc lengths. */
function buildCourse(mission) {
  const pts = mission.route;
  const segs = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segs.push(len); total += len;
  }
  const rings = [];
  for (let i = 0; i < mission.rings; i++) {
    const want = total * (i + 0.7) / (mission.rings + 0.9);
    let acc = 0, j = 0;
    while (j < segs.length - 1 && acc + segs[j] < want) { acc += segs[j]; j++; }
    const t = segs[j] ? (want - acc) / segs[j] : 0;
    const x = lerp(pts[j][0], pts[j + 1][0], t);
    const z = lerp(pts[j][1], pts[j + 1][1], t);
    const heading = Math.atan2(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]);
    rings.push({
      x, z, y: Math.max(mission.alt[i % mission.alt.length], terrainHeight(x, z) + 135),
      heading, radius: mission.ringRadius, done: false, centre: 0,
    });
  }
  // Fuel canisters float beside every third ring; balloons drift as soft obstacles.
  const pickups = rings.filter((_, i) => i % 3 === 1).map((r, i) => ({
    x: r.x + Math.cos(r.heading) * 130, z: r.z - Math.sin(r.heading) * 130,
    y: r.y + 12, taken: false, id: i,
  }));
  const balloons = [];
  for (let i = 0; i < 7; i++) {
    const r = rings[Math.floor(i * rings.length / 7)];
    balloons.push({
      x: r.x + (hash2(i, 3) - 0.5) * 700, z: r.z + (hash2(i, 8) - 0.5) * 700,
      y: r.y + 60 + hash2(i, 5) * 90, hue: i, hit: false,
    });
  }
  return { rings, pickups, balloons };
}

export class World {
  constructor() { this.reset(0); }

  reset(missionIndex = 0) {
    this.missionIndex = missionIndex;
    this.mission = MISSIONS[missionIndex];
    const course = buildCourse(this.mission);
    this.rings = course.rings; this.pickups = course.pickups; this.balloons = course.balloons;
    this.state = {
      x: 0, y: 300, z: -3300, heading: 0, pitch: 0, roll: 0,
      speed: PLANE.cruiseSpeed, throttle: 0.62, vy: 0,
      fuel: this.mission.fuel, hull: 100, score: 0, time: 0,
      ringIndex: 0, phase: 'fly', // fly -> land -> done | crashed
      grade: null, message: '', messageT: 0, stall: false, windX: 0, windZ: 0,
      lastCentre: 0, boost: false,
    };
    return this.state;
  }

  get target() {
    const s = this.state;
    if (s.phase === 'land') return { x: RUNWAY.x, y: RUNWAY.elev + 30, z: RUNWAY.z, radius: 90, runway: true };
    return this.rings[s.ringIndex] || null;
  }

  /**
   * Advance one fixed step. input: {pitch -1..1 (up positive), roll -1..1 (right positive),
   * throttleDelta, boost}. Returns an EVENT_* bitmask for sound and effects.
   */
  step(dt, input) {
    const s = this.state;
    if (s.phase === 'done' || s.phase === 'crashed') return 0;
    let events = 0;
    s.time += dt;
    if (s.messageT > 0) s.messageT -= dt;

    // Throttle and speed: boost burns fuel fast; an empty tank means a glide.
    s.throttle = clamp(s.throttle + (input.throttleDelta || 0) * dt, 0, 1);
    s.boost = !!input.boost && s.fuel > 0;
    const burn = (PLANE.fuelBurn * (0.35 + s.throttle) + (s.boost ? PLANE.boostBurn : 0)) * dt;
    const hadFuel = s.fuel > 0;
    s.fuel = Math.max(0, s.fuel - burn);
    if (hadFuel && s.fuel === 0) { events |= EVENT_FUEL; this.say('TANK EMPTY — GLIDE FOR THE STRIP'); }
    let targetSpeed = s.fuel > 0
      ? lerp(PLANE.minSpeed + 14, PLANE.maxSpeed, s.throttle) + (s.boost ? 22 : 0)
      : PLANE.stallSpeed + 6;
    targetSpeed -= Math.sin(s.pitch) * 26; // climbing bleeds speed, diving gains it
    s.speed += clamp(targetSpeed - s.speed, -14 * dt, 10 * dt);

    // Attitude: roll banks into a turn, pitch climbs or descends, stall drops the nose.
    const authority = clamp(s.speed / PLANE.cruiseSpeed, 0.35, 1.15);
    s.roll += clamp(input.roll * PLANE.maxRoll - s.roll, -2.6 * dt, 2.6 * dt);
    s.pitch += clamp(input.pitch * PLANE.maxPitch - s.pitch, -1.9 * dt, 1.9 * dt);
    const wasStall = s.stall;
    s.stall = s.speed < PLANE.stallSpeed && s.y > terrainHeight(s.x, s.z) + 24;
    if (s.stall) { s.pitch = Math.max(-0.42, s.pitch - 0.55 * dt); if (!wasStall) events |= EVENT_STALL; }
    s.heading += Math.sin(s.roll) * PLANE.turnRate * authority * dt;

    // Wind gusts push the airframe sideways, stronger on the rescue sortie.
    const gust = Math.sin(s.time * 0.7) + Math.sin(s.time * 1.9 + 2) * 0.6;
    s.windX = this.mission.wind * gust;
    s.windZ = this.mission.wind * Math.cos(s.time * 0.53) * 0.7;

    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    s.vy = Math.sin(s.pitch) * s.speed - (s.stall ? 13 : 0);
    s.x += (fx * Math.cos(s.pitch) * s.speed + s.windX) * dt;
    s.z += (fz * Math.cos(s.pitch) * s.speed + s.windZ) * dt;
    s.y += s.vy * dt;
    s.y = Math.min(s.y, 1250);

    // Rings: threading the disc, scored by how close to dead centre the pass was.
    const ring = this.rings[s.ringIndex];
    if (ring && s.phase === 'fly') {
      const d = Math.hypot(s.x - ring.x, s.y - ring.y, s.z - ring.z);
      if (d < ring.radius) {
        ring.done = true;
        ring.centre = clamp(1 - d / ring.radius, 0, 1);
        s.lastCentre = ring.centre;
        const bonus = ring.centre > 0.72 ? SCORE.centreBonus : ring.centre > 0.4 ? SCORE.nearBonus : 0;
        s.score += SCORE.ring + bonus;
        s.ringIndex++;
        events |= EVENT_RING;
        if (s.ringIndex >= this.rings.length) {
          s.phase = 'land';
          this.say('ALL RINGS CLEAR — LAND ON EMBER STRIP');
        } else {
          this.say(bonus === SCORE.centreBonus ? 'DEAD CENTRE! +1000'
            : bonus ? 'CLEAN THROUGH +700' : 'RING CLEAR +500');
        }
      }
    }

    for (const p of this.pickups) {
      if (!p.taken && Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z) < 42) {
        p.taken = true; s.fuel = Math.min(100, s.fuel + 26); s.score += SCORE.pickup;
        events |= EVENT_PICKUP; this.say('FUEL +26 · +150');
      }
    }
    for (const b of this.balloons) {
      if (!b.hit && Math.hypot(s.x - b.x, s.y - b.y, s.z - b.z) < 30) {
        b.hit = true; s.hull = Math.max(0, s.hull - 14); events |= EVENT_HIT;
        this.say('BALLOON STRIKE — HULL ' + Math.round(s.hull) + '%');
      }
    }

    // Ground contact: a graded landing on the strip, a hard arrival, or a crash.
    const ground = Math.max(terrainHeight(s.x, s.z), 0);
    if (s.y <= ground + 3 || (s.phase === 'land' && onRunway(s.x, s.z, 6) && s.y <= RUNWAY.elev + 15 && s.vy < 2)) {
      const strip = onRunway(s.x, s.z, 6);
      const gentle = s.vy > -13 && Math.abs(s.roll) < 0.4;
      if (strip && s.phase === 'land' && s.speed < 86 && gentle) {
        s.y = RUNWAY.elev + 3; s.phase = 'done';
        const style = clamp(1 - Math.abs(strip.across) / 40, 0, 1) * 0.5
          + clamp(1 - Math.abs(s.vy) / 9, 0, 1) * 0.3
          + clamp(1 - Math.max(0, s.speed - 38) / 40, 0, 1) * 0.2;
        s.grade = style > 0.82 ? 'S' : style > 0.62 ? 'A' : style > 0.42 ? 'B' : 'C';
        s.score += SCORE.landing[s.grade] + Math.round(s.hull) * SCORE.hullPerPoint
          + Math.round(s.fuel) * SCORE.fuelPerPoint
          + Math.max(0, Math.round(this.mission.par - s.time)) * SCORE.secondUnderPar;
        events |= EVENT_LANDED;
      } else if (strip && gentle && s.speed < 70) {
        // Touch-and-go before the course is finished: bounce back into the air.
        s.y = ground + 26; s.pitch = 0.22; s.hull = Math.max(0, s.hull - 4);
        events |= EVENT_HIT; this.say('TOUCH-AND-GO — FINISH THE RINGS FIRST');
      } else {
        s.phase = 'crashed'; s.hull = 0; events |= EVENT_CRASH;
        this.say(ground <= 0.5 ? 'DITCHED IN THE SEA' : 'CRASHED INTO THE ISLE');
      }
    }
    if (s.hull <= 0 && s.phase !== 'crashed') {
      s.phase = 'crashed'; events |= EVENT_CRASH; this.say('AIRFRAME GAVE UP');
    }
    return events;
  }

  say(text) { this.state.message = text; this.state.messageT = 2.6; }
}
