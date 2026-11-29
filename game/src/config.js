// GRAVITYWORKS — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size. All simulation numbers
// live here so a balance change never touches the engine or the renderer.

export const FIELD = { width: 1280, height: 720, groundY: 600 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** Gravity, px/s^2, and the air drag applied to every particle each step. */
export const GRAVITY = 1500;
export const DRAG = 0.999;

/** Constraint solver passes per step; more passes = stiffer, calmer stacks.
 * 10, not 4: welded closed loops (a truss tower, a stacked block tower)
 * fight the one-sided ground push, and with too few passes the residual
 * correction feeds back as energy until the structure launches itself. */
export const SOLVER_PASSES = 10;

/** The chasm the bridge challenge must span, and the two plateaus beside it. */
export const GAP = { x1: 500, x2: 780 };

/** Where the cart waits before a bridge run, and where it must arrive. */
export const CART = { startX: 430, startY: 540, goalX: 800 };

/** Tower challenge: the flag line a tower top must reach, and how long it must hold. */
export const TOWER = { flagY: 210, holdSeconds: 4 };

/** Demolition challenge: the pre-built tower's footprint, and the wrecking balls allowed. */
export const DEMO = { towerX: 950, towerBaseY: 600, balls: 3 };

/** Scrap costs. The player starts with START_SCRAP and earns more per challenge star. */
export const SCRAP = { start: 320, wood: 10, steel: 25, stone: 15, ball: 5, wheel: 20, rope: 8, tnt: 30, starBonus: 50 };

/** Beam and block sizes, in pixels. */
export const BEAM = { minLength: 40, maxLength: 320, thickness: 14 };
export const BLOCK = { size: 46 };
export const BALL = { radius: 16 };
export const WHEEL = { radius: 26 };
export const BARREL = { size: 38 };

/** Fastest speed any particle may carry, px/s. A safety valve, not a
 * brake: a fall from the top of the field peaks just under it, a blast
 * kick and a running wrecking ball stay well under it, but a solver
 * feedback loop cannot run away to 10.000 px/s and launch the yard. */
export const MAX_SPEED = 1500;

/** How far a beam may stretch past its rest length before it snaps, per material. */
export const BREAK = { wood: 0.22, steel: 0.4, stone: 0.16, rope: 0.6 };

/** Explosion reach and kick, in pixels and px/s. */
export const BLAST = { radius: 230, power: 900 };

export const PALETTE = {
  skyTop: '#7ec8f7',
  skyMid: '#bfe6fb',
  skyLow: '#ffe9b8',
  sun: '#ffd94d',
  hillFar: '#9db98a',
  hillNear: '#7aa86b',
  groundTop: '#6abe6a',
  groundDirt: '#8a5a33',
  groundDeep: '#6e4525',
  wood: '#b07a3e',
  woodDark: '#7d5426',
  woodLight: '#d9a45f',
  steel: '#8f9bb0',
  steelDark: '#5d6a80',
  steelLight: '#c7d2e2',
  stone: '#9a9a92',
  stoneDark: '#6f6f68',
  stoneLight: '#c9c9c0',
  rope: '#d8c08a',
  tnt: '#d23b2e',
  tntDark: '#8f231b',
  ball: '#e2574c',
  wheel: '#3d4451',
  panel: '#20242cee',
  panelEdge: '#ffffff2e',
  text: '#f4f6f8',
  muted: '#b9c0cc',
  gold: '#f2c94c',
  danger: '#ff5a4e',
  ok: '#58d68d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best stars are kept between visits (this browser only). */
export const BEST_KEY = 'gravityworks.best';
export const SOUND_KEY = 'gravityworks.sound';
