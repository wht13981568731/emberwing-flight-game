# EMBERWING — Sunset Archipelago Courier

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/wht13981568731/emberwing-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/wht13981568731/emberwing-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

A complete, original flight game for the make.fun **"Make the best flight game"** bounty
(`best-flight-game-20261220-1200`). You are the mail pilot of the Lantern Isles: thread the
golden lantern rings over a sunset archipelago, manage fuel and hull, dodge hot-air balloons,
and grease the landing on flare-lit Ember Strip.

No libraries, no images, no audio files, no network requests. The 3D world is a hand-written
software renderer on Canvas 2D (heightfield terrain, sea glitter, fog, clouds, trees, a
village, a lighthouse with a sweeping beam, boats, balloons), the sound is procedural
WebAudio, and the game plays offline from static files in a desktop browser.

## Play

```sh
node serve.ts          # then open http://localhost:8080
```

Or open `game/index.html` from any static host. Node 22.18+ is only needed for the local
server and the entry program; the game itself is plain HTML/JS.

## The three sorties

1. **Dawn Mail Run** — 8 wide rings at first light over the Lantern Isles, calm air.
2. **Canyon Rescue** — 10 tighter rings low between the red mesas in a gusting crosswind,
   flown from the lit instrument cockpit if you like.
3. **Ember Night Post** — 12 lantern rings at last light, a thin fuel tank, stars coming
   out, and a runway lit by flare pots and PAPI lights.

Each sortie: thread every ring in order (dead-centre passes pay double), sip fuel from the
red canisters floating beside the course, keep the hull intact, then land on Ember Strip.
The landing is graded S/A/B/C on centreline, touchdown sink rate and speed; score also
rewards remaining hull and fuel and beating par time. Best score persists in the browser.

## Controls

| Input | Action |
| --- | --- |
| Mouse move | Steer (bank and pitch toward the pointer) |
| Arrow keys / A, D | Bank and pitch |
| W / S or mouse wheel | Throttle up / down |
| Shift | Boost (burns fuel fast) |
| C | Chase view ⇄ instrument cockpit |
| P / Esc | Pause |
| R | Restart sortie |
| 1 / 2 / 3 | Pick a sortie |
| Enter / click | Start, next sortie |
| M | Mute |

Flight model: throttle-driven airspeed with climb/dive energy exchange, banked turns,
stall with nose-drop and horn below 30 m/s, wind gusts that push the airframe sideways
(strongest on the rescue sortie), fuel burn tied to throttle and boost, an engine-out glide
on an empty tank, balloon-strike hull damage, terrain and sea collision, touch-and-go
bounce if you land before finishing the course, and a graded final landing.

## HUD and cockpit

Compass tape with heading readout, mission card (ring count, score, time, best), speed in
knots, altitude in feet, fuel and hull bars, a circular minimap with islands, remaining
rings and the runway, a target diamond with distance that clamps to the screen edge,
centre-screen event messages, and flashing stall / low-fuel / hull warnings. The cockpit
view adds a glareshield with five lit gauges (airspeed, fuel, hull, altitude), an
artificial horizon, windshield pillars, nose and propeller arc. The chase view shows the
courier plane banked with contrails, nav lights, tail strobe and a dusk landing-light cone.

## Sound

Procedural WebAudio, no files: piston-engine drone following throttle, wind rush following
airspeed, ring chimes pitched by centre accuracy, pickup arpeggio, balloon thump, stall
horn, engine-out sigh, touchdown and graded landing fanfare, crash.

## Layout

- `game/index.html` — page shell; `game/src/` — ES modules:
  - `config.js` — missions, islands, runway, day phases, tuning, scoring
  - `world.js` — deterministic terrain, ring courses, flight physics, landing grading
  - `render.js` — software 3D renderer, plane, cockpit, HUD, screens
  - `input.js` — keyboard and mouse
  - `audio.js` — procedural sound
  - `shots.js` — deterministic screenshot scenes (`?shot=cover|dawn|cockpit|landing`)
  - `main.js` — boot, fixed-step loop, screen flow, attract mode, best score
- `screenshots/` — four real browser renders of the game (cover first by name);
  `shots.json` lists the scene behind each one.
- `main.ts` — the entry program (Node 22, standard library only): copies `game/` and
  `screenshots/` to `/output` and writes `/output/dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — copied from the competition kit unchanged.
- `serve.ts` — tiny static server for local play.
- `LICENSE` — MIT.

## Verify the entry locally

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
```

## Submission notes (for the entrant)

Submitting still requires, in the entrant's own accounts: a public GitHub repository owned
by the entrant (created after the competition opened, containing this tree at the submitted
commit), the AI coding-agent session transcripts that built the entry (sessions must have
started at or after the competition opened), and a Solana wallet linked to the make.fun
account to sign the entry message and receive any USDC prize. None of that is in this repo.
