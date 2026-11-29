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

import { BALL, BARREL, BEAM, BLAST, CART, DEMO, FIELD, GAP, SCRAP, STEP, TOWER } from './config.js';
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
    cartStall: 0,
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
    let len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 40) return null;
    // BEAM.maxLength is a real limit, not a suggestion: a 1200 px beam for
    // 10 scrap would span the gap in one drag and break the scrap economy.
    if (len > BEAM.maxLength) {
      const s = BEAM.maxLength / len;
      x2 = x1 + (x2 - x1) * s;
      y2 = y1 + (y2 - y1) * s;
      len = BEAM.maxLength;
    }
    if (!pay(COST[mat])) return null;
    const part = parts.beam(x1, y1, x2, y2, mat);
    state.parts.push(part);
    state.built += 1;
    // Build-phase freeze (bridge mode only): a beam is nailed where the
    // player puts it until the cart is released. Without this, the first
    // cantilever beam tips into the gap while the player is still dragging
    // the second one — the deck can never be built one beam at a time, and
    // the pieces scatter and launch the cart. The freeze ends at release
    // (or when the player leaves bridge mode); only the corners resting
    // on solid ground stay nailed, so the finished bridge is anchored at
    // both banks and live everywhere else.
    if (state.mode === MODE_BRIDGE) {
      for (const p of part.particles) p.pinned = true;
      part.frozen = true;
    }
    addEffect('dust', x2, y2, 3);
    return part;
  }

  /** End the bridge build phase: frozen beams go live, except the corners
   * resting on solid ground, which stay nailed to the bank. A corner
   * counts as resting when it sits over land (not the gap) within 12 px
   * of its ground-rest height. */
  function unfreezeBridge() {
    for (const part of state.parts) {
      if (!part.frozen || part.dead) continue;
      for (const p of part.particles) {
        const onLand = p.x < GAP.x1 || p.x > GAP.x2;
        const restY = FIELD.groundY - p.r;
        if (!(onLand && Math.abs(p.y - restY) <= 12)) p.pinned = false;
      }
      part.frozen = false;
    }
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

  function distToSeg(x, y, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((x - ax) * dx + (y - ay) * dy) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
  }

  function eraseAt(x, y) {
    // Nearest by any live edge or corner, not by centre: a 320 px beam's
    // centre can be 160 px from where the player clicked on it.
    let best = null;
    let bestD = 26;
    for (const part of state.parts) {
      if (part.dead) continue;
      let d = Infinity;
      for (const p of part.particles) {
        if (p.dead) continue;
        d = Math.min(d, Math.hypot(p.x - x, p.y - y) - p.r);
      }
      for (const c of part.constraints) {
        if (c.dead) continue;
        d = Math.min(d, distToSeg(x, y, c.a.x, c.a.y, c.b.x, c.b.y));
      }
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
    const made = [];
    // Rows sit exactly on each other (46 px apart, shared welded corners)
    // and the base row rests exactly on the ground (centre 571, not 577:
    // a bottom particle at y=600 starts 6 px inside the ground and the
    // first step kicks the whole tower). The rows are aligned, not
    // staggered: a staggered row rests on the row below by capsule
    // contact only, and the two meshes slide apart at ~35 px/s — the
    // tower crawled away with no player input at all. The capstone sits
    // over one column so its corners weld instead of resting loose.
    const rows = [571, 525, 479, 433];
    const cols = [[-48, 0, 48], [-48, 0, 48], [-48, 0], [-48, 0]];
    for (let level = 0; level < 4; level += 1) {
      const y = rows[level];
      for (const off of cols[level]) {
        const bx = x + off;
        const b = parts.block(bx, y, MAT_STONE);
        state.parts.push(b);
        made.push(b);
        b.home = { x: bx, y };
      }
    }
    const top = parts.block(x, 387, MAT_STONE);
    state.parts.push(top);
    made.push(top);
    top.home = { x, y: 387 };
    state.demoTower = made;
  }

  /** The title screen's living yard: a stable pyramid tower, loose balls
   * and a finished bridge with the cart waiting — nothing cantilevered,
   * so the backdrop stands instead of collapsing on its own. */
  function attract() {
    clearParts();
    state.mode = MODE_FREE;
    // A stone pyramid on the right plateau: two, two, one, then a ball.
    // Base row at 571 so its bottom particles rest exactly on the ground
    // instead of starting 6 px inside it.
    freePlace(TOOL_STONE, 1000, 571);
    freePlace(TOOL_STONE, 1048, 571);
    freePlace(TOOL_STONE, 1000, 525);
    freePlace(TOOL_STONE, 1048, 525);
    freePlace(TOOL_STONE, 1024, 479);
    // A block capstone, not a ball: a ball on the flat top gets shaken
    // off by the stack's own settling and rolls away on its own.
    freePlace(TOOL_STONE, 1024, 433);
    // A finished bridge across the gap, cart waiting at its foot.
    freeBeam(440, 594, 590, 566, MAT_WOOD);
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
    // Leaving bridge mode ends the build phase, so a half-built deck goes
    // live (still nailed at the banks) instead of staying frozen forever.
    if (mode !== MODE_BRIDGE) unfreezeBridge();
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
    unfreezeBridge();
    state.cart = parts.ball(CART.startX, CART.startY);
    state.cart.kind = 'cart';
    state.parts.push(state.cart);
    state.cartReleased = true;
    state.cartStall = 0;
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
      // A tower is at least three slow, substantial parts up past the
      // line — not one particle of flying rubble, and not one ball held
      // up by the grab tool. A part counts when it has a body (two or
      // more particles, so balls and wheels never count), a particle past
      // the line, its centre up in the tower's zone, and it is moving
      // slower than a walking pace.
      let count = 0;
      for (const part of state.parts) {
        if (part.dead || part.particles.length < 2) continue;
        const c = parts.centre(part);
        if (c.y >= TOWER.flagY + 140) continue;
        let above = false;
        let vx = 0;
        let vy = 0;
        let n = 0;
        for (const p of part.particles) {
          if (p.dead) continue;
          if (p.y < TOWER.flagY) above = true;
          vx += (p.x - p.ox) / STEP;
          vy += (p.y - p.oy) / STEP;
          n += 1;
        }
        if (above && n > 0 && Math.hypot(vx / n, vy / n) < 500) count += 1;
      }
      if (count >= 3) {
        state.towerHold += STEP;
        if (state.towerHold >= TOWER.holdSeconds) {
          awardStars('tower', state.built < 14 ? 3 : state.built < 22 ? 2 : 1, 'TOWER STANDING! ★');
        }
      } else {
        state.towerHold = 0;
      }
    } else if (state.mode === MODE_DEMO) {
      // Standing means still where it was built: within 40 px of its
      // home spot. The old rule (centre above a height) counted a
      // half-collapsed tower as standing and could even fire at rest.
      let standing = 0;
      let total = 0;
      for (const part of state.demoTower) {
        if (part.dead) continue;
        total += 1;
        const c = parts.centre(part);
        const h = part.home || c;
        if (Math.hypot(c.x - h.x, c.y - h.y) < 40) standing += 1;
      }
      if (total > 0 && standing <= 2 && state.demoBalls < DEMO.balls) {
        awardStars('demo', state.demoBalls === 2 ? 3 : state.demoBalls === 1 ? 2 : 1, 'TOWER DOWN! ★');
      }
    }
  }

  function step() {
    state.elapsed += STEP;
    const flags = engine.step();
    // The cart drives itself. The motor is strong and speed-capped: a
    // gentle nudge (0.05) used to lose to the beam-end capsule, whose
    // reflection ground the cart's speed from 148 px/s to 3 px/s in a few
    // steps and left it parked 30 px short of the lip forever. The motor
    // must out-push the capsule's leftward shove while the cart climbs
    // the lip, so it pushes hard (0.3 px/step) but only up to a 250 px/s
    // cruise — fast enough to roll, slow enough to stay on the deck.
    if (state.mode === MODE_BRIDGE && state.cart && !state.cart.dead) {
      const p = state.cart.particles[0];
      if (!p.dead) {
        const vx = (p.x - p.ox) / STEP;
        if (vx < 250) p.ox -= 0.3;
        // Climb assist: a beam's blunt end is a 7 px lip, and if the cart
        // ever does stall against something for half a second, give it
        // one hop high enough to clear the lip, then let it roll on.
        const vy = (p.y - p.oy) / STEP;
        if (vx < 20 && Math.abs(vy) < 60) {
          state.cartStall += STEP;
          if (state.cartStall > 0.5) {
            p.oy -= 3.0;
            state.cartStall = 0;
          }
        } else {
          state.cartStall = 0;
        }
      }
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
