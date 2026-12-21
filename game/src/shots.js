// Screenshot scenes behind ?shot=cover|dawn|cockpit|landing. Each stages the real world at a
// hand-picked moment of a real sortie — mid-course with rings already cleared, score banked,
// fuel and hull worn — so the frame is exactly what playing looks like, and the same scene
// always renders the same frame (the renderer clock is frozen for shots).

import { RUNWAY } from './config.js';
import { SCREEN_PLAY } from './render.js';

/** Place the plane `back` metres before ring `index`, lined up on its heading. */
function lineUpOnRing(world, index, back, lift, roll) {
  const s = world.state, ring = world.rings[index];
  s.x = ring.x - Math.sin(ring.heading) * back;
  s.z = ring.z - Math.cos(ring.heading) * back;
  s.y = ring.y + lift;
  s.heading = ring.heading;
  s.pitch = 0.03; s.roll = roll;
  s.ringIndex = index;
  world.rings.forEach((r, i) => { r.done = i < index; });
  s.phase = 'fly';
}

export function stageShot(name, world) {
  if (name === 'dawn') {
    world.reset(0);
    lineUpOnRing(world, 3, 520, 26, -0.34);
    Object.assign(world.state, {
      speed: 66, throttle: 0.72, fuel: 78, hull: 100, score: 2400, time: 64,
      message: 'CLEAN THROUGH +700', messageT: 2.4,
    });
    return { screen: SCREEN_PLAY, view: 'chase', best: 9200 };
  }
  if (name === 'cockpit') {
    world.reset(1);
    lineUpOnRing(world, 4, 460, 18, 0.22);
    Object.assign(world.state, {
      speed: 61, throttle: 0.66, fuel: 64, hull: 86, score: 3600, time: 92,
    });
    return { screen: SCREEN_PLAY, view: 'cockpit', best: 9200 };
  }
  if (name === 'landing') {
    world.reset(2);
    const s = world.state;
    world.rings.forEach((r) => { r.done = true; });
    s.ringIndex = world.rings.length;
    s.phase = 'land';
    s.x = RUNWAY.x + 60; s.z = RUNWAY.z - 1150; s.y = RUNWAY.elev + 165;
    s.heading = 0.05; s.pitch = -0.07; s.roll = 0.08;
    s.speed = 44; s.throttle = 0.34; s.fuel = 31; s.hull = 92;
    s.score = 8900; s.time = 186;
    s.message = 'ALL RINGS CLEAR — LAND ON EMBER STRIP'; s.messageT = 2.4;
    return { screen: SCREEN_PLAY, view: 'chase', best: 12400 };
  }
  // cover: the night post at last light, banked toward a lantern ring over the isles.
  world.reset(2);
  lineUpOnRing(world, 5, 340, 16, 0.30);
  Object.assign(world.state, {
    speed: 72, throttle: 0.8, fuel: 57, hull: 92, score: 5200, time: 118,
    message: 'DEAD CENTRE! +1000', messageT: 2.4, boost: false,
  });
  return { screen: SCREEN_PLAY, view: 'chase', best: 12400 };
}
