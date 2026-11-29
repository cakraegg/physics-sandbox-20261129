// The physics engine: verlet particles, distance constraints and collisions.
// Nothing here knows about parts, tools or drawing — it only moves points,
// keeps their distances, and bounces them off the static ground. A part is
// built from particles and constraints by parts.js; a break is a constraint
// whose strain passed its limit, which the engine reports so the world can
// puff dust and play a crack.
//
// Verlet integration keeps the simulation stable for stacks and bridges
// without velocity bookkeeping: a particle's velocity is where it was last
// step. Deterministic: same seed, same steps, same scene, every time.

import { DRAG, FIELD, GAP, GRAVITY, MAX_SPEED, SOLVER_PASSES, STEP } from './config.js';

export const EVENT_BREAK = 1;
export const EVENT_HARD_HIT = 2;
export const EVENT_EXPLODE = 4;

/** Static ground as line segments: left plateau, right plateau, and the two walls. */
export function groundSegments() {
  const y = FIELD.groundY;
  return [
    { x1: 0, y1: y, x2: GAP.x1, y2: y },
    { x1: GAP.x2, y1: y, x2: FIELD.width, y2: y },
    { x1: 0, y1: 0, x2: 0, y2: FIELD.height },
    { x1: FIELD.width, y1: 0, x2: FIELD.width, y2: FIELD.height },
  ];
}

export function createEngine() {
  const particles = [];
  const constraints = [];
  const segments = groundSegments();
  const events = { breaks: [], hits: [] };

  function addParticle(x, y, radius, invMass) {
    const p = { x, y, ox: x, oy: y, r: radius, invM: invMass, pinned: false, dead: false };
    particles.push(p);
    return p;
  }

  function addConstraint(a, b, stiffness, breakStrain, mat, radius) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const c = { a, b, rest: Math.hypot(dx, dy), stiff: stiffness, breakAt: breakStrain, mat, radius: radius ?? 6, dead: false, strain: 0 };
    constraints.push(c);
    return c;
  }

  function removeParticle(p) {
    p.dead = true;
  }

  function removeConstraint(c) {
    c.dead = true;
  }

  function integrate() {
    const g = GRAVITY * STEP * STEP;
    const maxStep = MAX_SPEED * STEP;
    for (const p of particles) {
      if (p.dead || p.pinned) continue;
      let vx = (p.x - p.ox) * DRAG;
      let vy = (p.y - p.oy) * DRAG;
      // Safety valve: a feedback loop (welded loop vs ground) can feed a
      // particle more speed every step; cap the step displacement so the
      // worst case is a hard jitter, never a launch off the top of the sky.
      const sp = Math.hypot(vx, vy);
      if (sp > maxStep) {
        vx *= maxStep / sp;
        vy *= maxStep / sp;
      }
      p.ox = p.x;
      p.oy = p.y;
      p.x += vx;
      p.y += vy + g;
    }
  }

  function solveConstraints() {
    for (let pass = 0; pass < SOLVER_PASSES; pass += 1) {
      for (const c of constraints) {
        if (c.dead) continue;
        const dx = c.b.x - c.a.x;
        const dy = c.b.y - c.a.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        // Share the correction by inverse mass; a pinned end takes none.
        const wa = c.a.pinned ? 0 : c.a.invM;
        const wb = c.b.pinned ? 0 : c.b.invM;
        const w = wa + wb;
        if (w === 0) continue;
        const diff = ((dist - c.rest) / dist) * c.stiff;
        const ox = dx * diff;
        const oy = dy * diff;
        c.a.x += ox * (wa / w);
        c.a.y += oy * (wa / w);
        c.b.x -= ox * (wb / w);
        c.b.y -= oy * (wb / w);
      }
    }
    // Breaks are judged only after the solver has settled, on the residual
    // strain: while passes are still running, a particle shared by three
    // beams is yanked between their corrections and reads a strain the
    // finished structure never has. Judging mid-solve snaps healthy joints.
    for (const c of constraints) {
      if (c.dead) continue;
      const dx = c.b.x - c.a.x;
      const dy = c.b.y - c.a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const strain = (dist - c.rest) / c.rest;
      c.strain = strain;
      if (strain > c.breakAt) {
        c.dead = true;
        events.breaks.push({ x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2, mat: c.mat, strain });
      }
    }
  }
  /**
   * One-sided ground and walls. The ground is a surface, not a line: a
   * particle resting on it must be pushed back UP, never away from the
   * line — the capsule rule below the line points down, into the earth,
   * and a stack slowly sinks, strains and tears itself apart. So a
   * horizontal segment only ever pushes up, a wall only ever pushes in.
   */
  function collideSegments() {
    for (const p of particles) {
      if (p.dead || p.pinned) continue;
      for (const s of segments) {
        const vx = p.x - p.ox;
        const vy = p.y - p.oy;
        if (s.y1 === s.y2) {
          // Ground: flat top at y1, solid below it.
          if (p.x < s.x1 - p.r || p.x > s.x2 + p.r) continue;
          const pen = p.y + p.r - s.y1;
          // Friction engages for anything touching the ground, not only
          // for a particle already sinking into it: a stack resting
          // exactly at pen = 0 used to keep whatever sideways nudge it
          // had picked up, sliding forever, because this branch never ran.
          if (pen <= -0.5) continue;
          if (pen > 0) p.y -= pen;
          const vn = vy;
          p.ox = p.x - vx * 0.99;
          if (vn > 0) {
            p.oy = p.y - (-vn * 0.32);
            if (vn > 260 * STEP) events.hits.push({ x: p.x, y: p.y, hard: vn > 520 * STEP });
          }
        } else {
          // Wall: solid outside it, open inside.
          const inside = s.x1 === 0 ? 1 : -1;
          const pen = inside > 0 ? p.r - p.x : p.x - (FIELD.width - p.r);
          if (pen <= 0) continue;
          if (p.y < Math.min(s.y1, s.y2) || p.y > Math.max(s.y1, s.y2)) continue;
          p.x += inside * pen;
          const vn = vx * inside;
          if (vn < 0) {
            p.ox = p.x - (-vn * 0.32) * inside;
            p.oy = p.y - vy * 0.99;
          }
        }
      }
    }
  }

  function collideParticles() {
    const n = particles.length;
    for (let i = 0; i < n; i += 1) {
      const a = particles[i];
      if (a.dead) continue;
      for (let j = i + 1; j < n; j += 1) {
        const b = particles[j];
        if (b.dead) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) / d * 0.5;
        const w = a.invM + b.invM || 1;
        const wa = a.invM / w;
        const wb = b.invM / w;
        a.x -= dx * push * 2 * wa;
        a.y -= dy * push * 2 * wa;
        b.x += dx * push * 2 * wb;
        b.y += dy * push * 2 * wb;
      }
    }
  }

  /**
   * Particle against every live constraint, treated as a capsule: this is
   * what a ball rolls on — a beam deck is its edges, not just its corners.
   * Without it a cart would fall between a beam's end particles.
   */
  function collideConstraints() {
    for (const p of particles) {
      if (p.dead || p.pinned) continue;
      for (const c of constraints) {
        if (c.dead) continue;
        if (c.a === p || c.b === p) continue;
        const dx = c.b.x - c.a.x;
        const dy = c.b.y - c.a.y;
        const len2 = dx * dx + dy * dy || 1;
        let t = ((p.x - c.a.x) * dx + (p.y - c.a.y) * dy) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = c.a.x + dx * t;
        const cy = c.a.y + dy * t;
        const px = p.x - cx;
        const py = p.y - cy;
        const min = p.r + c.radius;
        const d = Math.hypot(px, py);
        if (d >= min || d === 0) continue;
        // The correction is capped: (min-d)/d explodes as d approaches 0,
        // so a particle landing exactly on an edge used to be teleported
        // 12 px in one step (750 px/s), and the kick rattled every stack
        // built on it. Ease out over a few steps instead.
        const push = Math.min((min - d) / d, 5 / d);
        const vx = p.x - p.ox;
        const vy = p.y - p.oy;
        p.x += px * push;
        p.y += py * push;
        const nx = px / d;
        const ny = py / d;
        const vn = vx * nx + vy * ny;
        if (vn < 0) {
          const bounce = -vn * 0.25;
          p.ox = p.x - (vx - nx * (vn + bounce)) * 0.995;
          p.oy = p.y - (vy - ny * (vn + bounce)) * 0.995;
        }
        // Resting friction on the contact: a stack resting on another
        // stack keeps a sideways nudge forever without it, because a
        // capsule contact preserves tangential velocity almost exactly.
        // Gentle (0.95) so a cart still rolls freely on a beam deck.
        {
          const tvx = p.x - p.ox;
          const tvy = p.y - p.oy;
          const tvn = tvx * nx + tvy * ny;
          const tx = tvx - nx * tvn;
          const ty = tvy - ny * tvn;
          p.ox = p.x - (nx * tvn + tx * 0.95);
          p.oy = p.y - (ny * tvn + ty * 0.95);
        }
      }
    }
  }

  /** One fixed step. Returns bit flags plus the break/hit lists, which the caller drains. */
  function step() {
    events.breaks.length = 0;
    events.hits.length = 0;
    integrate();
    solveConstraints();
    collideSegments();
    collideConstraints();
    collideParticles();
    // The safety valve, applied to the finished step: collisions and the
    // solver move particles after integrate() already capped them, so a
    // feedback loop can still hand a particle a wild speed here. Clamp
    // the step displacement itself by moving where it was, never where it
    // is, so the cap is a speed limit and not a teleport.
    {
      const maxStep = MAX_SPEED * STEP;
      for (const p of particles) {
        if (p.dead || p.pinned) continue;
        const vx = p.x - p.ox;
        const vy = p.y - p.oy;
        const sp = Math.hypot(vx, vy);
        if (sp > maxStep) {
          p.ox = p.x - vx * (maxStep / sp);
          p.oy = p.y - vy * (maxStep / sp);
        }
      }
    }
    // Anything that fell in the pit is gone: without a floor there it
    // would fall forever, gathering speed and tunnelling through the world.
    for (const p of particles) {
      if (!p.dead && p.y > 1200) p.dead = true;
    }
    let flags = 0;
    if (events.breaks.length > 0) flags |= EVENT_BREAK;
    if (events.hits.length > 0) flags |= EVENT_HARD_HIT;
    return flags;
  }

  /** Radial kick: every live particle inside radius is shoved away from (x, y). */
  function blast(x, y, radius, power) {
    for (const p of particles) {
      if (p.dead || p.pinned) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius || d === 0) continue;
      const kick = power * (1 - d / radius) * STEP;
      p.x += (dx / d) * kick;
      p.y += (dy / d) * kick;
      p.ox -= (dx / d) * kick * 0.6;
      p.oy -= (dy / d) * kick * 0.6;
    }
    return EVENT_EXPLODE;
  }

  function sweep() {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      if (particles[i].dead) particles.splice(i, 1);
    }
    for (let i = constraints.length - 1; i >= 0; i -= 1) {
      const c = constraints[i];
      if (c.dead || c.a.dead || c.b.dead) constraints.splice(i, 1);
    }
  }

  return { particles, constraints, segments, events, addParticle, addConstraint, removeParticle, removeConstraint, step, blast, sweep };
}
