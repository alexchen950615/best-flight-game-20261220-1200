# Glacier Rescue — Kestrel Over the Icefall

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/alexchen950615/best-flight-game-20261220-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/alexchen950615/best-flight-game-20261220-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

An alpine rescue flight game for the [make.fun best flight game bounty](https://make.fun/bounty/best-flight-game-20261220-1200).
Climbers are stranded above the icefall and the weather window is closing: thread the
orange rescue rings down the glacier valley, drop supply pods by parachute onto the
orange tents, then put the Kestrel ski-plane down on the glacier strip — gently.

![Cover](screenshots/1-cover.jpg)

## The sorties

1. **Dawn Icefall** — calm air, wide rings, first light on the seracs.
2. **Crevasse Run** — crosswind off the west ridge, tighter line, low sun.
3. **Storm Summit** — gusts, blowing snow, dusk. The climbers cannot wait.

Each sortie scores rings (with a dead-centre bonus), pods on target, the landing
grade (S/A/B/C), fuel and airframe remaining, and time against par. Best score is
kept in `localStorage`.

## Controls

| Key | Action |
| --- | --- |
| Enter | launch / fly again |
| W / S | throttle up / down |
| ↑ / ↓ | pitch |
| ← / → | bank and turn |
| Shift | boost (burns fuel fast) |
| Space | drop a supply pod |
| C | camera: chase → cockpit → orbit |
| G | autopilot assist on/off |
| 1 / 2 / 3 | pick course on the title screen |
| P | pause · R restart · M sound · Esc back to base |
| Mouse | steer by pointer position; click to launch |

Watch the stall: slow flight with the nose high drops the wing. Crosswind pushes
you off the centreline on final — crab into it, flare over the threshold flags,
and mind the sink rate. Fuel is finite; boost is a loan you repay in range.

## How it is built

No libraries, no assets, no network: a software-3D canvas renderer over a
procedural heightfield valley (glacier, moraine stripe, crevasse bands, pine
slopes, refuge cabins with woodsmoke, seracs), a chase/cockpit/orbit camera, a
full HUD (compass ribbon, speed and altitude tapes, fuel/hull/throttle, valley
map, target marker), and WebAudio-synthesised engine, wind, chimes and warnings.

Source is split by job under `game/src/`:

- `config.js` — courses, flight constants, scoring
- `world.js` — terrain height, surface colour, seeded scenery
- `flight.js` — flight model, autopilot assist, landing judgement
- `render.js` — sky, terrain, rings, ski-plane, cockpit instruments
- `hud.js` — compass, tapes, gauges, warnings, valley map
- `audio.js` — synthesised engine/wind/effects
- `main.js` — input, state machine, pods, particles, frame loop

## Run it

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

Or open `game/index.html` from any static server. The hand-in program copies
`game/` and `screenshots/` to the output directory and writes `dossier.json`
with the kit's vendored library:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed — see `LICENSE`.
