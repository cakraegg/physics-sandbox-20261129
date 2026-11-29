# GRAVITYWORKS — build it, break it, rebuild it

[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/cakraegg/physics-sandbox-20261129/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/cakraegg/physics-sandbox-20261129/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

A complete, original 2D physics sandbox game for the make.fun bounty
[best-physics-sandbox-game-20261129-0300](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
($100, 50 places paid). It plays offline in a desktop browser from its own
static files — no library, no network request.

## How to play

Open `game/index.html` (or run `node serve.ts` and open http://localhost:8080).

- **Drag** with a build tool (wood, steel, rope) to place beams; **click** to
  drop balls, wheels, stone blocks and TNT barrels.
- **Grab** drags parts around; **Erase** removes them; **Blast** detonates.
- Keys `1–0` pick tools, `P` pauses, `C` clears the yard.
- Four modes (top bar): **Bebas** (free build), **Jembatan** (bridge the
  chasm, then release the self-driving cart), **Menara** (build a tower past
  the flag line and hold it 4 seconds), **Runtuhkan** (knock the stone tower
  down with three wrecking balls).
- Parts cost scrap; each challenge star pays +50 scrap. Beams glow red as
  they strain and snap when overloaded — a bridge that is too weak really
  collapses, and the cart really falls in the gap.

## How it works

- `game/src/physics.js` — verlet particles, distance constraints, ground and
  beam-deck collisions. Deterministic: fixed 1/60 s steps, seeded RNG.
- `game/src/parts.js` — beams, blocks, balls, wheels, ropes, TNT barrels.
- `game/src/world.js` — tools, scrap, challenges, scoring, effects.
- `game/src/render.js` — canvas drawing: materials, stress glow, toolbar, HUD.
- `game/src/input.js` — mouse/keyboard, drag-to-build, grab, erase, blast.
- `game/src/shots.js` — the four staged screenshot scenes (real sim runs).
- `game/src/main.js` — boot, fixed-step loop, screens, procedural sound.

Screenshots in `screenshots/` are real renders of this code in a browser
(`?shot=start|build|play|end&seed=7`), never edited or composited.
