// The world: the game's rules and state, with no drawing and no browser in
// it. It owns the engine, the parts, the tools, the scrap purse, the three
// challenges and the free-play mode, plus the dust and flash effects the
// engine's events feed. step() advances one fixed step and returns what
// happened, so the caller can react without the world knowing about screens
// or sound.
//
// Modes: free (build anything), bridge (span the gap, roll the cart across),
// tower (reach the flag line and hold it), demo (knock the tower down with
// three wrecking balls). Each challenge pays scrap per star earned.

import { BALL, BARREL, BLAST, CART, DEMO, FIELD, GAP, SCRAP, STEP, TOWER } from './config.js';
import { createEngine, EVENT_BREAK, EVENT_EXPLODE, EVENT_HARD_HIT } from './physics.js';
import { createParts, MAT_BALL, MAT_ROPE, MAT_STEEL, MAT_STONE, MAT_TNT, MAT_WHEEL, MAT_WOOD } from './parts.js';

export const MODE_FREE = 'free';
export const MODE_BRIDGE = 'bridge';
export const MODE_TOWER = 'tower';
export const MODE_DEMO = 'demo';

export const TOOL_WOOD = 'wood';
export const TOOL_STEEL = 'steel';
export const TOOL_STONE = 'stone';
export const TOOL_BALL = 'ball';
export const TOOL_WHEEL = 'wheel';
export const TOOL_ROPE = 'rope';
export const TOOL_TNT = 'tnt';
export const TOOL_GRAB = 'grab';
export const TOOL_ERASE = 'erase';
export const TOOL_BLAST = 'blast';

export const COST = {
  [TOOL_WOOD]: SCRAP.wood,
  [TOOL_STEEL]: SCRAP.steel,
  [TOOL_STONE]: SCRAP.stone,
  [TOOL_BALL]: SCRAP.ball,
  [TOOL_WHEEL]: SCRAP.wheel,
  [TOOL_ROPE]: SCRAP.rope,
  [TOOL_TNT]: SCRAP.tnt,
  [TOOL_GRAB]: 0,
  [TOOL_ERASE]: 0,
  [TOOL_BLAST]: 0,
};

export function createWorld(random) {
  const engine = createEngine();
  const parts = createParts(engine);
  const state = {
    mode: MODE_FREE,
    tool: TOOL_WOOD,
    scrap: SCRAP.start,
    stars: { free: 0, bridge: 0, tower: 0, demo: 0 },
    parts: [],
    effects: [],
    floats: [],
    cart: null,
    cartReleased: false,
    demoBalls: DEMO.balls,
    demoTower: [],
    towerHold: 0,
    challengeDone: false,
    message: '',
    messageAt: 0,
    elapsed: 0,
    breaks: 0,
    built: 0,
  };

  function addEffect(kind, x, y, n) {
    for (let i = 0; i < n; i += 1) {
      const a = random() * Math.PI * 2;
      const speed = 40 + random() * 160;
      state.effects.push({
        kind, x, y,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 60,
        life: 0.5 + random() * 0.7, age: 0,
        size: 2 + random() * 5,
      });
    }
  }

  function addFloat(text, x, y, color) {
    state.floats.push({ text, x, y, color, age: 0, life: 1.4 });
  }

  function say(message) {
    state.message = message;
    state.messageAt = state.elapsed;
  }

  function pay(cost) {
    if (state.scrap < cost) {
      say('Not enough scrap — finish a challenge to earn more.');
      return false;
    }
    state.scrap -= cost;
    return true;
  }

  function placeBeam(x1, y1, x2, y2, mat) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 40) return null;
    if (!pay(COST[mat])) return null;
    const part = parts.beam(x1, y1, x2, y2, mat);
    state.parts.push(part);
    state.built += 1;
    addEffect('dust', x2, y2, 3);
    return part;
  }

  /** Free placement for scripted scenes (title backdrop, screenshots): no scrap charged. */
  function freeBeam(x1, y1, x2, y2, mat) {
    const part = parts.beam(x1, y1, x2, y2, mat);
    state.parts.push(part);
    return part;
  }

  function freePlace(tool, x, y) {
    let part = null;
    if (tool === TOOL_BALL) part = parts.ball(x, y);
    else if (tool === TOOL_WHEEL) part = parts.wheel(x, y);
    else if (tool === TOOL_STONE) part = parts.block(x, y, MAT_STONE);
    else if (tool === TOOL_TNT) part = parts.barrel(x, y);
    if (part) state.parts.push(part);
    return part;
  }

  function placeAt(tool, x, y) {
    if (!pay(COST[tool])) return null;
    let part = null;
    if (tool === TOOL_BALL) part = parts.ball(x, y);
    else if (tool === TOOL_WHEEL) part = parts.wheel(x, y);
    else if (tool === TOOL_STONE) part = parts.block(x, y, MAT_STONE);
    else if (tool === TOOL_TNT) part = parts.barrel(x, y);
    if (part) {
      state.parts.push(part);
      state.built += 1;
      addEffect('dust', x, y, 4);
    }
    return part;
  }

  function eraseAt(x, y) {
    let best = null;
    let bestD = 30;
    for (const part of state.parts) {
      if (part.dead) continue;
      const c = parts.centre(part);
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < bestD) { bestD = d; best = part; }
    }
    if (best) {
      const c = parts.centre(best);
      parts.destroy(best);
      addEffect('dust', c.x, c.y, 8);
      say('Part removed.');
    }
    return best;
  }

  function explodeAt(x, y) {
    engine.blast(x, y, BLAST.radius, BLAST.power);
    addEffect('fire', x, y, 26);
    addEffect('smoke', x, y, 12);
    for (const part of state.parts) {
      if (part.kind !== 'barrel' || part.dead) continue;
      const c = parts.centre(part);
      if (Math.hypot(c.x - x, c.y - y) < BLAST.radius) parts.destroy(part);
    }
    return EVENT_EXPLODE;
  }

  function nearestParticle(x, y, maxD) {
    let best = null;
    let bestD = maxD;
    for (const p of engine.particles) {
      if (p.dead || p.pinned) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function buildDemoTower() {
    const x = DEMO.towerX;
    const base = DEMO.towerBaseY;
    const made = [];
    for (let level = 0; level < 4; level += 1) {
      const y = base - 23 - level * 46;
      const w = level < 2 ? 3 : 2;
      for (let i = 0; i < w; i += 1) {
        const bx = x + (i - (w - 1) / 2) * 48;
        const b = parts.block(bx, y, MAT_STONE);
        state.parts.push(b);
        made.push(b);
      }
      if (level === 1) {
        const beam = parts.beam(x - 60, y - 24, x + 60, y - 24, MAT_WOOD);
        state.parts.push(beam);
        made.push(beam);
      }
    }
    const top = parts.ball(x, base - 4 * 46 - 30);
    state.parts.push(top);
    made.push(top);
    state.demoTower = made;
  }

  /** The title screen's living yard: a stable pyramid tower, loose balls
   * and a finished bridge with the cart waiting — nothing cantilevered,
   * so the backdrop stands instead of collapsing on its own. */
  function attract() {
    clearParts();
    state.mode = MODE_FREE;
    // A stone pyramid on the right plateau: two, two, one, then a ball.
    freePlace(TOOL_STONE, 1000, 577);
    freePlace(TOOL_STONE, 1048, 577);
    freePlace(TOOL_STONE, 1000, 531);
    freePlace(TOOL_STONE, 1048, 531);
    freePlace(TOOL_STONE, 1024, 485);
    freePlace(TOOL_BALL, 1024, 446);
    // A finished bridge across the gap, cart waiting at its foot.
    freeBeam(440, 600, 590, 566, MAT_WOOD);
    freeBeam(590, 566, 700, 566, MAT_STEEL);
    freeBeam(700, 566, 810, 588, MAT_WOOD);
    freePlace(TOOL_WHEEL, 350, 574);
    freePlace(TOOL_BALL, 250, 584);
    freePlace(TOOL_BALL, 300, 584);
    freePlace(TOOL_TNT, 180, 581);
    say('Build it. Break it. Rebuild it.');
  }

  function clearParts() {
    for (const part of state.parts) parts.destroy(part);
    state.parts.length = 0;
    state.cart = null;
    state.cartReleased = false;
    state.demoTower = [];
    state.towerHold = 0;
    state.challengeDone = false;
    engine.sweep();
  }

  function setMode(mode) {
    // Switching modes keeps what the player built: only the demolition
    // level clears the yard, because its tower is the level itself.
    if (mode === MODE_DEMO) {
      clearParts();
      buildDemoTower();
    } else {
      state.cart = null;
      state.cartReleased = false;
      state.demoTower = [];
      state.towerHold = 0;
      state.challengeDone = false;
    }
    state.mode = mode;
    state.challengeDone = false;
    state.demoBalls = DEMO.balls;
    state.towerHold = 0;
    if (mode === MODE_DEMO) {
      say('Knock the tower down — 3 wrecking balls. Click the cannon to fire.');
    } else if (mode === MODE_BRIDGE) {
      say('Bridge the gap, then release the cart. It must reach the far side.');
    } else if (mode === MODE_TOWER) {
      say('Build a tower that reaches the flag line and holds for 4 seconds.');
    } else {
      say('Free build — anything goes. Break it, rebuild it.');
    }
  }

  function releaseCart() {
    if (state.mode !== MODE_BRIDGE || state.cartReleased) return;
    state.cart = parts.ball(CART.startX, CART.startY);
    state.cart.kind = 'cart';
    state.parts.push(state.cart);
    state.cartReleased = true;
    say('Cart rolling…');
  }

  function fireDemoBall() {
    if (state.mode !== MODE_DEMO || state.demoBalls <= 0) return;
    state.demoBalls -= 1;
    const b = parts.ball(90, 300);
    b.kind = 'wreck';
    // A running start: shove it toward the tower.
    b.particles[0].ox -= 9;
    state.parts.push(b);
    addEffect('dust', 90, 300, 6);
    if (state.demoBalls === 0) say('Last ball away — watch the tower.');
  }

  function awardStars(key, n, text) {
    if (state.stars[key] >= n) return;
    state.stars[key] = n;
    state.scrap += SCRAP.starBonus * n;
    state.challengeDone = true;
    addFloat(text, FIELD.width / 2, 260, '#f2c94c');
    say(`${text} (+${SCRAP.starBonus * n} scrap)`);
  }

  function checkChallenges() {
    if (state.challengeDone) return;
    if (state.mode === MODE_BRIDGE && state.cart && !state.cart.dead) {
      const c = parts.centre(state.cart);
      if (c.x > CART.goalX && c.y > FIELD.groundY - 60) {
        const spent = SCRAP.start - state.scrap;
        awardStars('bridge', spent < 150 ? 3 : spent < 220 ? 2 : 1, 'BRIDGE HELD! ★');
      } else if (c.y > FIELD.groundY + 120) {
        state.cart.dead = true;
        parts.destroy(state.cart);
        state.cart = null;
        state.cartReleased = false;
        say('The cart fell in the gap — strengthen the bridge and try again.');
      }
    } else if (state.mode === MODE_TOWER) {
      let top = FIELD.height;
      for (const part of state.parts) {
        if (part.dead) continue;
        for (const p of part.particles) if (!p.dead && p.y < top) top = p.y;
      }
      if (top < TOWER.flagY) {
        state.towerHold += STEP;
        if (state.towerHold >= TOWER.holdSeconds) {
          awardStars('tower', state.built < 14 ? 3 : state.built < 22 ? 2 : 1, 'TOWER STANDING! ★');
        }
      } else {
        state.towerHold = 0;
      }
    } else if (state.mode === MODE_DEMO) {
      let standing = 0;
      let total = 0;
      for (const part of state.demoTower) {
        if (part.dead) continue;
        total += 1;
        const c = parts.centre(part);
        if (c.y < FIELD.groundY - 120) standing += 1;
      }
      if (total > 0 && standing <= Math.ceil(total * 0.2) && state.demoBalls < DEMO.balls) {
        awardStars('demo', state.demoBalls === 2 ? 3 : state.demoBalls === 1 ? 2 : 1, 'TOWER DOWN! ★');
      }
    }
  }

  function step() {
    state.elapsed += STEP;
    const flags = engine.step();
    // The cart drives itself: a gentle nudge each step, so it rolls across
    // a bridge that holds and falls into the gap on one that does not.
    if (state.mode === MODE_BRIDGE && state.cart && !state.cart.dead) {
      const p = state.cart.particles[0];
      if (!p.dead) p.ox -= 0.05;
    }
    if (flags & EVENT_BREAK) {
      for (const b of engine.events.breaks) {
        state.breaks += 1;
        addEffect('dust', b.x, b.y, 5);
      }
    }
    if (flags & EVENT_HARD_HIT) {
      for (const h of engine.events.hits) {
        if (h.hard) addEffect('dust', h.x, h.y, 3);
      }
    }
    // A barrel that takes a genuinely hard hit detonates: the whole
    // barrel's centre speed, not one jittering corner particle, so a
    // barrel resting in a stack never goes off on its own.
    for (const part of state.parts) {
      if (part.kind !== 'barrel' || part.dead || !part.armed) continue;
      let vx = 0;
      let vy = 0;
      let n = 0;
      for (const p of part.particles) {
        if (p.dead) continue;
        vx += (p.x - p.ox) / STEP;
        vy += (p.y - p.oy) / STEP;
        n += 1;
      }
      if (n > 0 && Math.hypot(vx / n, vy / n) > 900) {
        part.armed = false;
        const c = parts.centre(part);
        explodeAt(c.x, c.y);
        parts.destroy(part);
      }
    }
    for (let i = state.effects.length - 1; i >= 0; i -= 1) {
      const e = state.effects[i];
      e.age += STEP;
      e.x += e.vx * STEP;
      e.y += e.vy * STEP;
      e.vy += 300 * STEP;
      if (e.age >= e.life) state.effects.splice(i, 1);
    }
    for (let i = state.floats.length - 1; i >= 0; i -= 1) {
      const f = state.floats[i];
      f.age += STEP;
      f.y -= 24 * STEP;
      if (f.age >= f.life) state.floats.splice(i, 1);
    }
    checkChallenges();
    return flags;
  }

  setMode(MODE_FREE);
  return {
    state, engine, parts,
    setMode, placeBeam, placeAt, freeBeam, freePlace, eraseAt, explodeAt, nearestParticle,
    releaseCart, fireDemoBall, clearParts, attract, step, say,
  };
}
