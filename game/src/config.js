// EMBERWING — Sunset Archipelago Courier. Every tuning number, colour and mission in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window, so no
// rule below depends on the screen size. World units are metres; the sea is y=0.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const FONT = '"Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif';
export const BEST_KEY = 'emberwing.best';

/** The three sorties. Each threads its rings in order, then lands on the home runway. */
export const MISSIONS = [
  {
    id: 'dawn-mail', name: 'Sortie 1 · Dawn Mail Run', short: 'DAWN MAIL RUN',
    brief: 'Carry the morning post over the Lantern Isles. Thread 8 golden rings, '
      + 'mind the fuel gauge, then grease the landing on Ember Strip.',
    phase: 'dawn', rings: 8, ringRadius: 54, fuel: 100, wind: 1.2, par: 150,
    route: [[0, -2600], [-700, -1500], [500, -500], [-900, 600], [300, 1600], [0, 2400]],
    alt: [210, 300, 180, 340, 230, 280, 190, 240],
  },
  {
    id: 'canyon-rescue', name: 'Sortie 2 · Canyon Rescue', short: 'CANYON RESCUE',
    brief: 'A fishing crew is stranded past the red canyon. Fly 10 tighter rings low '
      + 'between the mesas in a gusting crosswind and bring the medicine home.',
    phase: 'noon', rings: 10, ringRadius: 46, fuel: 92, wind: 4.5, par: 175,
    route: [[0, -2600], [1100, -1700], [-1200, -700], [900, 300], [-800, 1300], [0, 2400]],
    alt: [170, 260, 150, 320, 190, 280, 160, 300, 200, 230],
  },
  {
    id: 'ember-night', name: 'Sortie 3 · Ember Night Post', short: 'EMBER NIGHT POST',
    brief: 'Last light over the archipelago. 12 lantern rings, a thin fuel tank and a '
      + 'runway lit by flare pots — the night post must get through.',
    phase: 'dusk', rings: 12, ringRadius: 42, fuel: 84, wind: 2.6, par: 200,
    route: [[0, -2600], [-1400, -1600], [1300, -600], [-1100, 500], [900, 1500], [0, 2400]],
    alt: [240, 180, 330, 200, 300, 170, 320, 210, 280, 190, 260, 220],
  },
];

/** Sky, sea, fog and light for each time of day. */
export const PHASES = {
  dawn: {
    skyTop: '#2b3a6e', skyMid: '#c65d7b', skyLow: '#ffb36b', sun: '#ffd9a0', sunEl: 0.10,
    fog: [255, 179, 140], fogNear: 900, fogFar: 5200, sea: [38, 92, 120], seaHi: [255, 170, 110],
    ambient: 0.78, stars: 0.15, cloud: 'rgba(255,214,190,',
  },
  noon: {
    skyTop: '#1d6fb8', skyMid: '#5fb2e8', skyLow: '#cfeef7', sun: '#fff6d8', sunEl: 0.62,
    fog: [190, 226, 242], fogNear: 1200, fogFar: 6400, sea: [22, 110, 140], seaHi: [190, 240, 250],
    ambient: 1.0, stars: 0, cloud: 'rgba(255,255,255,',
  },
  dusk: {
    skyTop: '#141a3d', skyMid: '#6e2f5e', skyLow: '#ff7e47', sun: '#ffb347', sunEl: 0.045,
    fog: [240, 130, 95], fogNear: 800, fogFar: 4800, sea: [26, 52, 92], seaHi: [255, 140, 80],
    ambient: 0.66, stars: 0.55, cloud: 'rgba(255,170,150,',
  },
};

/** Named islands of the archipelago: centre, radius, peak height, character. */
export const ISLANDS = [
  { name: 'Ember Isle', x: 0, z: 2900, r: 1250, peak: 300, kind: 'home' },
  { name: 'Lantern Cay', x: -1500, z: -1900, r: 950, peak: 380, kind: 'green' },
  { name: 'Gull Rock', x: 1450, z: -1500, r: 820, peak: 460, kind: 'rock' },
  { name: 'Red Mesa', x: -1750, z: 100, r: 1150, peak: 520, kind: 'mesa' },
  { name: 'Palm Sisters', x: 1600, z: 700, r: 900, peak: 320, kind: 'green' },
  { name: 'Widow Peak', x: -600, z: 1500, r: 800, peak: 610, kind: 'rock' },
  { name: 'Turtle Atoll', x: 700, z: -2900, r: 1000, peak: 240, kind: 'atoll' },
  { name: 'Far Ember', x: 2400, z: 2400, r: 1100, peak: 430, kind: 'mesa' },
  { name: 'Mistral Isle', x: -2600, z: 2500, r: 1050, peak: 390, kind: 'green' },
];

/** Home runway on Ember Isle: centre, heading (radians, 0 = north/+z), length, width. */
export const RUNWAY = { x: 0, z: 3050, heading: Math.PI, length: 760, width: 64, elev: 26 };

export const PLANE = {
  minSpeed: 16, stallSpeed: 30, cruiseSpeed: 58, maxSpeed: 98, boostSpeed: 118,
  turnRate: 1.0, pitchRate: 0.62, maxPitch: 0.52, maxRoll: 1.05,
  fuelBurn: 0.16, boostBurn: 0.85,
};

export const SCORE = {
  ring: 500, centreBonus: 500, nearBonus: 200, pickup: 150,
  hullPerPoint: 12, fuelPerPoint: 6, secondUnderPar: 8,
  landing: { S: 1500, A: 1000, B: 600, C: 250 },
};
