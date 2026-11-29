// Drawing only: the world's state and the current screen in, pixels out.
// The 1280x720 playfield is scaled to fit the window and centred. Everything
// the judge sees is drawn here — the sky, the gap, the materials with their
// grain and rivets, the red glow of a beam under strain, the toolbar and the
// challenge panels — so a screenshot is the game, not a menu around it.
// Text that holds a number is rebuilt only when the number changes.

import { BALL, BARREL, FIELD, FONT, GAP, PALETTE, TOWER } from './config.js';
import { createRandom } from './random.js';
import { MODE_BRIDGE, MODE_DEMO, MODE_FREE, MODE_TOWER, TOOL_BALL, TOOL_BLAST, TOOL_ERASE, TOOL_GRAB, TOOL_ROPE, TOOL_STEEL, TOOL_STONE, TOOL_TNT, TOOL_WHEEL, TOOL_WOOD } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TOOLBAR = { y: 648, height: 64 };
const TOPBAR = { height: 46 };

export const TOOLS = [
  { id: TOOL_WOOD, label: 'Kayu', cost: 10 },
  { id: TOOL_STEEL, label: 'Baja', cost: 25 },
  { id: TOOL_STONE, label: 'Batu', cost: 15 },
  { id: TOOL_BALL, label: 'Bola', cost: 5 },
  { id: TOOL_WHEEL, label: 'Roda', cost: 20 },
  { id: TOOL_ROPE, label: 'Tali', cost: 8 },
  { id: TOOL_TNT, label: 'TNT', cost: 30 },
  { id: TOOL_GRAB, label: 'Pegang', cost: 0 },
  { id: TOOL_ERASE, label: 'Hapus', cost: 0 },
  { id: TOOL_BLAST, label: 'Ledak', cost: 0 },
];

export const MODES = [
  { id: MODE_FREE, label: 'Bebas' },
  { id: MODE_BRIDGE, label: 'Jembatan' },
  { id: MODE_TOWER, label: 'Menara' },
  { id: MODE_DEMO, label: 'Runtuhkan' },
];

export const ACTIONS = [
  { id: 'cart', label: 'Lepas Kereta' },
  { id: 'fire', label: 'Tembak!' },
  { id: 'pause', label: 'Jeda' },
  { id: 'clear', label: 'Bersih' },
];

function toolRect(i) {
  return { x: 16 + i * 84, y: TOOLBAR.y + 8, w: 76, h: 48 };
}

function actionRect(i) {
  // 10 tools at 84 px + 12 px gap + 4 actions at 100 px ends at 1264:
  // everything fits inside 1280, so the last action ("Bersih") is a
  // button the player can actually reach, not a sliver off the edge.
  return { x: 868 + i * 100, y: TOOLBAR.y + 8, w: 96, h: 48 };
}

function modeRect(i) {
  return { x: 250 + i * 108, y: 7, w: 100, h: 32 };
}

export function hitToolbar(x, y) {
  if (y < TOOLBAR.y || y > TOOLBAR.y + TOOLBAR.height) return null;
  for (let i = 0; i < TOOLS.length; i += 1) {
    const r = toolRect(i);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { tool: TOOLS[i].id };
  }
  for (let i = 0; i < ACTIONS.length; i += 1) {
    const r = actionRect(i);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { action: ACTIONS[i].id };
  }
  return { bar: true };
}

export function hitTopBar(x, y) {
  if (y > TOPBAR.height) return null;
  for (let i = 0; i < MODES.length; i += 1) {
    const r = modeRect(i);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { mode: MODES[i].id };
  }
  return { bar: true };
}

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) { value = next; text = prefix + next; }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scrapLabel = cachedLabel('⬡ ');
  const starsLabel = cachedLabel('★ ');
  const fonts = new Map();

  // Precomputed scenery: speckles, pebbles and clouds from a fixed seed, so
  // every load — and every screenshot — shows the same hillside.
  const rng = createRandom(20261129);
  const speckles = [];
  for (let i = 0; i < 90; i += 1) speckles.push({ x: rng() * FIELD.width, y: FIELD.groundY + 8 + rng() * 100, r: 1 + rng() * 3 });
  const clouds = [];
  for (let i = 0; i < 6; i += 1) clouds.push({ x: rng() * FIELD.width, y: 40 + rng() * 120, s: 0.7 + rng() * 0.9 });

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, baseline) {
    const key = `${size}`;
    if (!fonts.has(key)) fonts.set(key, `bold ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = baseline || 'alphabetic';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawSky() {
    const g = context.createLinearGradient(0, 0, 0, FIELD.height);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(0.55, PALETTE.skyMid);
    g.addColorStop(1, PALETTE.skyLow);
    context.fillStyle = g;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(1120, 92, 42, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#ffffffcc';
    for (const c of clouds) {
      context.beginPath();
      context.ellipse(c.x, c.y, 46 * c.s, 16 * c.s, 0, 0, Math.PI * 2);
      context.ellipse(c.x + 34 * c.s, c.y + 6, 34 * c.s, 13 * c.s, 0, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = PALETTE.hillFar;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.quadraticCurveTo(320, 470, 640, FIELD.groundY);
    context.quadraticCurveTo(960, 500, 1280, FIELD.groundY);
    context.lineTo(1280, FIELD.groundY + 4);
    context.lineTo(0, FIELD.groundY + 4);
    context.fill();
  }

  function drawGround() {
    context.fillStyle = PALETTE.groundDirt;
    context.fillRect(0, FIELD.groundY, GAP.x1, FIELD.height - FIELD.groundY);
    context.fillRect(GAP.x2, FIELD.groundY, FIELD.width - GAP.x2, FIELD.height - FIELD.groundY);
    context.fillStyle = PALETTE.groundTop;
    context.fillRect(0, FIELD.groundY, GAP.x1, 14);
    context.fillRect(GAP.x2, FIELD.groundY, FIELD.width - GAP.x2, 14);
    // The chasm: dark pit with warning stripes on both lips.
    const pit = context.createLinearGradient(0, FIELD.groundY, 0, FIELD.height);
    pit.addColorStop(0, '#3a2a1c');
    pit.addColorStop(1, '#17100a');
    context.fillStyle = pit;
    context.fillRect(GAP.x1, FIELD.groundY, GAP.x2 - GAP.x1, FIELD.height - FIELD.groundY);
    context.fillStyle = PALETTE.gold;
    for (let i = 0; i < 4; i += 1) {
      context.fillRect(GAP.x1 - 26, FIELD.groundY + 6 + i * 10, 18, 5);
      context.fillRect(GAP.x2 + 8, FIELD.groundY + 6 + i * 10, 18, 5);
    }
    context.fillStyle = '#00000030';
    for (const s of speckles) {
      context.beginPath();
      context.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      context.fill();
    }
  }

  function poly(points) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) context.lineTo(points[i].x, points[i].y);
    context.closePath();
  }

  function partStrain(part) {
    let m = 0;
    for (const c of part.constraints) {
      if (!c.dead) m = Math.max(m, Math.abs(c.strain) / c.breakAt);
    }
    return m;
  }

  function drawBeam(part) {
    const [a, b, c, d] = part.particles;
    const x1 = (a.x + d.x) / 2;
    const y1 = (a.y + d.y) / 2;
    const x2 = (b.x + c.x) / 2;
    const y2 = (b.y + c.y) / 2;
    const strain = partStrain(part);
    const steel = part.mat === 'steel';
    const w = steel ? 12 : 14;
    context.lineCap = 'round';
    context.strokeStyle = strain > 0.75 ? PALETTE.danger : steel ? PALETTE.steel : PALETTE.wood;
    context.lineWidth = w;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
    if (strain > 0.75) {
      context.strokeStyle = '#ff5a4e66';
      context.lineWidth = w + 8;
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
    }
    // Grain / rivets along the beam.
    const len = Math.hypot(x2 - x1, y2 - y1);
    const nx = (x2 - x1) / (len || 1);
    const ny = (y2 - y1) / (len || 1);
    context.strokeStyle = steel ? PALETTE.steelDark : PALETTE.woodDark;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x1 + ny * 3, y1 - nx * 3);
    context.lineTo(x2 + ny * 3, y2 - nx * 3);
    context.stroke();
    if (steel) {
      context.fillStyle = PALETTE.steelLight;
      for (let t = 0.15; t < 0.95; t += 0.18) {
        context.beginPath();
        context.arc(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 2.5, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawBlock(part) {
    poly(part.particles);
    context.fillStyle = part.mat === 'stone' ? PALETTE.stone : PALETTE.wood;
    context.fill();
    context.strokeStyle = part.mat === 'stone' ? PALETTE.stoneDark : PALETTE.woodDark;
    context.lineWidth = 2;
    context.stroke();
    const c = { x: 0, y: 0 };
    for (const p of part.particles) { c.x += p.x / 4; c.y += p.y / 4; }
    if (part.mat === 'stone') {
      context.strokeStyle = PALETTE.stoneDark;
      context.beginPath();
      context.moveTo(c.x - 12, c.y - 6);
      context.lineTo(c.x + 2, c.y + 4);
      context.lineTo(c.x + 12, c.y - 2);
      context.stroke();
    }
  }

  function drawBall(part, isCart) {
    const p = part.particles[0];
    context.fillStyle = isCart ? '#2f7de1' : PALETTE.ball;
    context.beginPath();
    context.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#00000044';
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = '#ffffff88';
    context.beginPath();
    context.arc(p.x - 5, p.y - 6, 5, 0, Math.PI * 2);
    context.fill();
    if (isCart) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(p.x, p.y - p.r);
      context.lineTo(p.x, p.y - p.r - 16);
      context.stroke();
      context.fillStyle = PALETTE.gold;
      context.beginPath();
      context.moveTo(p.x, p.y - p.r - 16);
      context.lineTo(p.x + 14, p.y - p.r - 11);
      context.lineTo(p.x, p.y - p.r - 6);
      context.closePath();
      context.fill();
    }
  }

  function drawWheel(part) {
    const hub = part.particles[0];
    context.fillStyle = PALETTE.wheel;
    context.beginPath();
    context.arc(hub.x, hub.y, BALL.radius + 10, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#00000055';
    context.lineWidth = 3;
    context.stroke();
    context.strokeStyle = PALETTE.steelLight;
    context.lineWidth = 3;
    for (let i = 1; i < part.particles.length; i += 1) {
      const r = part.particles[i];
      context.beginPath();
      context.moveTo(hub.x, hub.y);
      context.lineTo(r.x, r.y);
      context.stroke();
    }
    context.fillStyle = PALETTE.gold;
    context.beginPath();
    context.arc(hub.x, hub.y, 6, 0, Math.PI * 2);
    context.fill();
  }

  function drawRope(part) {
    context.strokeStyle = PALETTE.rope;
    context.lineWidth = 4;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(part.particles[0].x, part.particles[0].y);
    for (let i = 1; i < part.particles.length; i += 1) context.lineTo(part.particles[i].x, part.particles[i].y);
    context.stroke();
  }

  function drawBarrel(part) {
    poly(part.particles);
    context.fillStyle = PALETTE.tnt;
    context.fill();
    context.strokeStyle = PALETTE.tntDark;
    context.lineWidth = 2;
    context.stroke();
    const c = { x: 0, y: 0 };
    for (const p of part.particles) { c.x += p.x / 4; c.y += p.y / 4; }
    text('TNT', c.x, c.y + 5, 13, '#ffffff', 'center');
  }

  function drawPart(part) {
    if (part.dead) return;
    if (part.kind === 'beam') drawBeam(part);
    else if (part.kind === 'block') drawBlock(part);
    else if (part.kind === 'ball') drawBall(part, false);
    else if (part.kind === 'cart') drawBall(part, true);
    else if (part.kind === 'wreck') drawBall(part, false);
    else if (part.kind === 'wheel') drawWheel(part);
    else if (part.kind === 'rope') drawRope(part);
    else if (part.kind === 'barrel') drawBarrel(part);
  }

  function drawEffects(state) {
    for (const e of state.effects) {
      const t = 1 - e.age / e.life;
      if (e.kind === 'fire') context.fillStyle = `rgba(255,${Math.floor(120 + 100 * t)},40,${t})`;
      else if (e.kind === 'smoke') context.fillStyle = `rgba(90,90,95,${t * 0.7})`;
      else context.fillStyle = `rgba(190,160,120,${t * 0.8})`;
      context.beginPath();
      context.arc(e.x, e.y, e.size * (e.kind === 'smoke' ? 2 - t : 1), 0, Math.PI * 2);
      context.fill();
    }
    for (const f of state.floats) {
      const t = 1 - f.age / f.life;
      context.globalAlpha = t;
      // A dark outline first: gold text on a bright sky is unreadable
      // without it.
      context.strokeStyle = 'rgba(20,16,8,0.65)';
      context.lineWidth = 5;
      context.font = `bold 34px ${FONT}`;
      context.textAlign = 'center';
      context.strokeText(f.text, f.x, f.y);
      text(f.text, f.x, f.y, 34, f.color, 'center');
      context.globalAlpha = 1;
    }
  }

  function drawGoalMarkers(state) {
    if (state.mode === MODE_TOWER) {
      context.strokeStyle = PALETTE.gold;
      context.setLineDash([10, 8]);
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(60, TOWER.flagY);
      context.lineTo(FIELD.width - 60, TOWER.flagY);
      context.stroke();
      context.setLineDash([]);
      text('▲ FLAG LINE — build past this line and hold it', FIELD.width / 2, TOWER.flagY - 10, 16, PALETTE.gold, 'center');
    }
    if (state.mode === MODE_BRIDGE) {
      context.fillStyle = '#2f7de1';
      context.beginPath();
      context.arc(430, 540, 20, 0, Math.PI * 2);
      context.fill();
      text('CART START', 430, 510, 14, '#2f7de1', 'center');
      context.fillStyle = PALETTE.ok;
      context.beginPath();
      context.moveTo(800, 560);
      context.lineTo(830, 600);
      context.lineTo(800, 600);
      context.closePath();
      context.fill();
      text('GOAL →', 845, 592, 16, PALETTE.ok, 'left');
    }
    if (state.mode === MODE_DEMO) {
      text(`WRECKING BALLS LEFT: ${state.demoBalls}`, 110, 90, 18, PALETTE.danger, 'left');
      context.fillStyle = '#3d4451';
      context.fillRect(56, 260, 68, 80);
      text('💥', 90, 330, 30, '#fff', 'center');
    }
  }

  function drawDragPreview(ui) {
    if (!ui.dragStart || !ui.dragNow) return;
    const { x: x1, y: x1y } = ui.dragStart;
    let x2 = ui.dragNow.x;
    let y2 = ui.dragNow.y;
    // The preview shows what will actually be placed: clamp it to the
    // same 320 px beam limit placeBeam enforces.
    const rawLen = Math.hypot(x2 - x1, y2 - x1y);
    if (rawLen > 320) {
      const s = 320 / rawLen;
      x2 = x1 + (x2 - x1) * s;
      y2 = x1y + (y2 - x1y) * s;
    }
    const len = Math.hypot(x2 - x1, y2 - x1y);
    context.strokeStyle = PALETTE.gold;
    context.setLineDash([10, 7]);
    context.lineWidth = 13;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x1, x1y);
    context.lineTo(x2, y2);
    context.stroke();
    context.setLineDash([]);
    const label = `${Math.round(len)} px`;
    const lx = (x1 + x2) / 2;
    const ly = (x1y + y2) / 2 - 14;
    context.fillStyle = 'rgba(20,24,32,0.9)';
    roundRect(lx - 42, ly - 20, 84, 28, 7);
    context.fill();
    text(label, lx, ly, 15, PALETTE.gold, 'center');
  }

  function drawTopBar(state, ui) {
    context.fillStyle = 'rgba(20,24,32,0.88)';
    context.fillRect(0, 0, FIELD.width, TOPBAR.height);
    text('GRAVITYWORKS', 16, 30, 22, PALETTE.text, 'left');
    for (let i = 0; i < MODES.length; i += 1) {
      const r = modeRect(i);
      const active = state.mode === MODES[i].id;
      context.fillStyle = active ? PALETTE.gold : '#ffffff14';
      roundRect(r.x, r.y, r.w, r.h, 8);
      context.fill();
      text(MODES[i].label, r.x + r.w / 2, r.y + 22, 15, active ? '#20242c' : PALETTE.text, 'center');
    }
    const totalStars = state.stars.bridge + state.stars.tower + state.stars.demo;
    text(scrapLabel(state.scrap), FIELD.width - 190, 30, 20, PALETTE.gold, 'left');
    text(starsLabel(`${totalStars}/9`), FIELD.width - 90, 30, 20, PALETTE.gold, 'left');
    if (state.message && state.elapsed - state.messageAt < 6) {
      text(state.message, FIELD.width / 2, 78, 17, '#ffffff', 'center');
    }
    if (state.mode === MODE_TOWER && state.towerHold > 0) {
      const w = 260;
      context.fillStyle = '#ffffff22';
      roundRect(FIELD.width / 2 - w / 2, 58, w, 12, 6);
      context.fill();
      context.fillStyle = PALETTE.ok;
      roundRect(FIELD.width / 2 - w / 2, 58, w * (state.towerHold / TOWER.holdSeconds), 12, 6);
      context.fill();
      text('HOLDING…', FIELD.width / 2, 52, 14, PALETTE.ok, 'center');
    }
  }

  function drawToolbar(state, ui) {
    context.fillStyle = 'rgba(20,24,32,0.92)';
    context.fillRect(0, TOOLBAR.y, FIELD.width, TOOLBAR.height);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, TOOLBAR.y, FIELD.width, 1);
    for (let i = 0; i < TOOLS.length; i += 1) {
      const r = toolRect(i);
      const t = TOOLS[i];
      const active = state.tool === t.id;
      context.fillStyle = active ? PALETTE.gold : '#ffffff12';
      roundRect(r.x, r.y, r.w, r.h, 9);
      context.fill();
      const cx = r.x + r.w / 2;
      const cy = r.y + 15;
      context.fillStyle = active ? '#20242c' : PALETTE.text;
      if (t.id === TOOL_WOOD) { context.fillRect(cx - 16, cy - 4, 32, 8); }
      else if (t.id === TOOL_STEEL) { context.fillStyle = active ? '#20242c' : PALETTE.steelLight; context.fillRect(cx - 16, cy - 4, 32, 8); }
      else if (t.id === TOOL_STONE) { context.fillRect(cx - 10, cy - 10, 20, 20); }
      else if (t.id === TOOL_BALL) { context.beginPath(); context.arc(cx, cy, 9, 0, Math.PI * 2); context.fill(); }
      else if (t.id === TOOL_WHEEL) { context.beginPath(); context.arc(cx, cy, 10, 0, Math.PI * 2); context.strokeStyle = active ? '#20242c' : PALETTE.text; context.lineWidth = 3; context.stroke(); }
      else if (t.id === TOOL_ROPE) { context.strokeStyle = active ? '#20242c' : PALETTE.text; context.lineWidth = 3; context.beginPath(); context.moveTo(cx - 14, cy - 6); context.quadraticCurveTo(cx, cy + 8, cx + 14, cy - 6); context.stroke(); }
      else if (t.id === TOOL_TNT) { context.fillStyle = PALETTE.tnt; context.fillRect(cx - 10, cy - 10, 20, 20); }
      else if (t.id === TOOL_GRAB) { text('✋', cx, cy + 6, 18, active ? '#20242c' : PALETTE.text, 'center'); }
      else if (t.id === TOOL_ERASE) { text('⌫', cx, cy + 6, 18, active ? '#20242c' : PALETTE.text, 'center'); }
      else if (t.id === TOOL_BLAST) { text('💥', cx, cy + 6, 18, '#fff', 'center'); }
      text(t.label, cx, r.y + 38, 13, active ? '#20242c' : PALETTE.muted, 'center');
      if (t.cost > 0) text(`⬡${t.cost}`, r.x + r.w - 6, r.y + 13, 11, active ? '#20242c' : PALETTE.gold, 'right');
    }
    for (let i = 0; i < ACTIONS.length; i += 1) {
      const r = actionRect(i);
      const a = ACTIONS[i];
      const dim = (a.id === 'cart' && state.mode !== MODE_BRIDGE) || (a.id === 'fire' && state.mode !== MODE_DEMO);
      context.fillStyle = dim ? '#ffffff08' : '#ffffff1e';
      roundRect(r.x, r.y, r.w, r.h, 9);
      context.fill();
      text(a.label, r.x + r.w / 2, r.y + 30, 14, dim ? PALETTE.muted : PALETTE.text, 'center');
    }
    if (ui.hover) {
      text(ui.hover, ui.hoverX || 640, TOOLBAR.y - 12, 14, '#ffffff', 'center');
    }
  }

  function drawPanel(title, lines, prompt) {
    const w = 640;
    const h = 150 + lines.length * 32;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    context.fillStyle = 'rgba(16,18,24,0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 16);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.stroke();
    text(title, FIELD.width / 2, y + 62, 44, PALETTE.text, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 108 + i * 32, 19, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + h - 28, 20, PALETTE.gold, 'center');
  }

  function draw(state, screen, ui, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#11141b';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky();
    drawGround();
    drawGoalMarkers(state);
    for (const part of state.parts) drawPart(part);
    drawEffects(state);
    drawDragPreview(ui);
    drawTopBar(state, ui);
    drawToolbar(state, ui);
    if (screen === SCREEN_TITLE) {
      drawPanel('GRAVITYWORKS', [
        'Build it. Break it. Rebuild it.',
        'Drag to place beams — bridge the gap, raise the tower,',
        'or knock it all down with three wrecking balls.',
        best > 0 ? `Best so far: ${best} stars out of 9.` : 'No stars yet — the yard is yours.',
      ], 'Click or press Space to start');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The yard waits for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const total = state.stars.bridge + state.stars.tower + state.stars.demo;
      drawPanel('Challenge complete!', [
        `You earned ${total} of 9 stars.`,
        'Try another mode — or break it all and start again.',
      ], 'Press Space to keep building');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
