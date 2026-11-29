// Part factories: every thing the player can place, built from the engine's
// particles and constraints. A part owns its particles and constraints, its
// material (which sets its weight, stiffness and snap point), its cost, and
// the shape the renderer draws. Parts are the only thing the world, the
// toolbar and the screenshot stager talk to — the engine never sees them.
//
// Masses are inverse mass on the particle: wood is light, steel heavy, stone
// heaviest. A beam is a stiff rectangle of four particles (edges plus both
// diagonals); a wheel is a hub with a rim; a rope is a loose chain.

import { BALL, BARREL, BLOCK, BREAK, WHEEL } from './config.js';

export const MAT_WOOD = 'wood';
export const MAT_STEEL = 'steel';
export const MAT_STONE = 'stone';
export const MAT_ROPE = 'rope';
export const MAT_BALL = 'ball';
export const MAT_WHEEL = 'wheel';
export const MAT_TNT = 'tnt';

const INV_MASS = { wood: 1, steel: 0.55, stone: 0.4, rope: 1, ball: 0.8, wheel: 0.7, tnt: 0.6 };
const STIFF = { wood: 1, steel: 1, stone: 1, rope: 0.85, ball: 1, wheel: 1, tnt: 1 };

let nextId = 1;

function corners(engine, cx, cy, hw, hh, angle, invM, radius, weld, owners) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const pts = [];
  for (const [lx, ly] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
    const x = cx + lx * cos - ly * sin;
    const y = cy + lx * sin + ly * cos;
    if (weld) {
      // Weld: an endpoint landing on another part's corner joins it, so a
      // bridge is one truss instead of loose planks resting on each other.
      // Without this, end-to-end beams only touch by friction and the deck
      // sags, stretches and snaps under its own weight.
      let shared = null;
      for (const p of engine.particles) {
        if (p.dead) continue;
        if (Math.abs(p.x - x) < 9 && Math.abs(p.y - y) < 9 && Math.hypot(p.x - x, p.y - y) < 9) { shared = p; break; }
      }
      if (shared) {
        owners.set(shared, (owners.get(shared) ?? 1) + 1);
        pts.push(shared);
        continue;
      }
    }
    const p = engine.addParticle(x, y, radius, invM);
    owners.set(p, 1);
    pts.push(p);
  }
  return pts;
}

function linkAll(engine, pts, mat) {
  const made = [];
  const radius = mat === MAT_ROPE ? 3 : 7;
  const pairs = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
  for (const [i, j] of pairs) {
    made.push(engine.addConstraint(pts[i], pts[j], STIFF[mat], BREAK[mat], mat, radius));
  }
  return made;
}

export function createParts(engine) {
  // How many parts share each particle: a welded corner belongs to two
  // parts, and destroying one must not pull the particle out from under
  // the other.
  const owners = new Map();

  function base(kind, mat, particles, constraints, extra) {
    const part = { id: nextId, kind, mat, particles, constraints, dead: false, ...extra };
    nextId += 1;
    return part;
  }

  /** A beam between two points: a rectangle along the drag line. */
  function beam(x1, y1, x2, y2, mat) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const half = len / 2;
    const thick = mat === MAT_STEEL ? 6 : 7;
    const pts = corners(engine, cx, cy, half, thick, angle, INV_MASS[mat], 5, true, owners);
    const cons = linkAll(engine, pts, mat);
    return base('beam', mat, pts, cons, { x1, y1, x2, y2, len, angle });
  }

  /** A solid block: a square that stacks and crushes. Its corners weld to
   * whatever they land on: without the weld, stacked blocks rest 13 px
   * apart on their collision skins and the tower falls apart at rest.
   * (10 solver passes + the speed cap keep welded stacks calm; see the
   * loop note in config.js.) */
  function block(x, y, mat) {
    const half = BLOCK.size / 2;
    const pts = corners(engine, x, y, half, half, 0, INV_MASS[mat], 6, true, owners);
    const cons = linkAll(engine, pts, mat);
    return base('block', mat, pts, cons, { x, y, size: BLOCK.size });
  }

  /** A bouncy ball: one particle, no constraints. */
  function ball(x, y) {
    const p = engine.addParticle(x, y, BALL.radius, INV_MASS[MAT_BALL]);
    owners.set(p, 1);
    return base('ball', MAT_BALL, [p], [], { x, y, radius: BALL.radius });
  }

  /** A wheel: hub plus eight rim particles, spokes and rim. */
  function wheel(x, y) {
    const hub = engine.addParticle(x, y, 6, INV_MASS[MAT_WHEEL]);
    owners.set(hub, 1);
    const rim = [];
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const p = engine.addParticle(x + Math.cos(a) * WHEEL.radius, y + Math.sin(a) * WHEEL.radius, 5, INV_MASS[MAT_WHEEL]);
      owners.set(p, 1);
      rim.push(p);
    }
    const cons = [];
    for (let i = 0; i < 8; i += 1) {
      cons.push(engine.addConstraint(hub, rim[i], 1, 0.3, MAT_WHEEL));
      cons.push(engine.addConstraint(rim[i], rim[(i + 1) % 8], 1, 0.3, MAT_WHEEL));
    }
    return base('wheel', MAT_WHEEL, [hub, ...rim], cons, { x, y, radius: WHEEL.radius });
  }

  /** A rope: a chain of six particles, anchored at its first end when pinned. */
  function rope(x1, y1, x2, y2) {
    const pts = [];
    const n = 6;
    for (let i = 0; i < n; i += 1) {
      const t = i / (n - 1);
      const p = engine.addParticle(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 3, INV_MASS[MAT_ROPE]);
      owners.set(p, 1);
      pts.push(p);
    }
    const cons = [];
    for (let i = 0; i < n - 1; i += 1) {
      cons.push(engine.addConstraint(pts[i], pts[i + 1], STIFF[MAT_ROPE], BREAK[MAT_ROPE], MAT_ROPE));
    }
    return base('rope', MAT_ROPE, pts, cons, { x1, y1, x2, y2 });
  }

  /** A TNT barrel: a red square that detonates on a hard hit or a click.
   * Its corners weld like a block's, for the same stacking reason. */
  function barrel(x, y) {
    const half = BARREL.size / 2;
    const pts = corners(engine, x, y, half, half, 0, INV_MASS[MAT_TNT], 6, true, owners);
    const cons = linkAll(engine, pts, MAT_TNT);
    return base('barrel', MAT_TNT, pts, cons, { x, y, size: BARREL.size, armed: true });
  }

  function destroy(part) {
    part.dead = true;
    for (const p of part.particles) {
      const left = (owners.get(p) ?? 1) - 1;
      if (left <= 0) {
        owners.delete(p);
        engine.removeParticle(p);
      } else {
        owners.set(p, left);
      }
    }
    for (const c of part.constraints) engine.removeConstraint(c);
  }

  function centre(part) {
    let x = 0;
    let y = 0;
    let n = 0;
    for (const p of part.particles) {
      if (p.dead) continue;
      x += p.x;
      y += p.y;
      n += 1;
    }
    if (n === 0) return { x: 0, y: 0 };
    return { x: x / n, y: y / n };
  }

  return { beam, block, ball, wheel, rope, barrel, destroy, centre };
}
