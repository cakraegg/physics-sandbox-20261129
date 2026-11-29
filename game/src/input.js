// Keyboard and pointer input. The canvas reports pointer positions in the
// 1280x720 logical field; this module turns them into tool actions. A beam
// is a press-drag-release; a ball, wheel or block is a click; grab pins the
// nearest particle to the pointer while held; erase and blast act on click.
// One-shot presses (start, pause) are queued as bit flags and taken once by
// the loop, so a press between two frames is never lost or counted twice.

import { FIELD } from './config.js';
import { hitToolbar, hitTopBar, SCREEN_PLAY } from './render.js';
import { COST, TOOL_BALL, TOOL_BLAST, TOOL_ERASE, TOOL_GRAB, TOOL_ROPE, TOOL_STEEL, TOOL_STONE, TOOL_TNT, TOOL_WHEEL, TOOL_WOOD } from './world.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const KEYS = {
  Digit1: TOOL_WOOD, Digit2: TOOL_STEEL, Digit3: TOOL_STONE, Digit4: TOOL_BALL,
  Digit5: TOOL_WHEEL, Digit6: TOOL_ROPE, Digit7: TOOL_TNT, Digit8: TOOL_GRAB,
  Digit9: TOOL_ERASE, Digit0: TOOL_BLAST,
};

/** getScreen reports the current screen, so a click on the title or
 * complete panel starts the game instead of placing a beam behind it. */
export function createInput(canvas, world, getScreen) {
  let actions = 0;
  let dragStart = null;
  let dragNow = null;
  let grabbed = null;
  let pointer = { x: 0, y: 0 };
  let down = false;

  function toField(event) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const ox = (rect.width - FIELD.width * scale) / 2;
    const oy = (rect.height - FIELD.height * scale) / 2;
    return {
      x: (event.clientX - rect.left - ox) / scale,
      y: (event.clientY - rect.top - oy) / scale,
    };
  }

  function beamTool() {
    return world.state.tool === TOOL_WOOD || world.state.tool === TOOL_STEEL || world.state.tool === TOOL_ROPE;
  }

  window.addEventListener('keydown', (event) => {
    if (KEYS[event.code]) {
      world.state.tool = KEYS[event.code];
      return;
    }
    if (event.code === 'Space' || event.code === 'Enter') {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (event.code === 'KeyP' || event.code === 'Escape') {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyC') {
      world.clearParts();
    } else return;
    event.preventDefault();
  });

  canvas.addEventListener('pointerdown', (event) => {
    const p = toField(event);
    pointer = p;
    down = true;
    // Off the play screen, any click is "start" — the title says so, and
    // a drag begun behind the panel used to spend scrap on a hidden beam.
    if (!getScreen || getScreen() !== SCREEN_PLAY) {
      actions |= ACTION_CONFIRM;
      return;
    }
    const top = hitTopBar(p.x, p.y);
    if (top && top.mode) { world.setMode(top.mode); return; }
    if (top) return;
    const bar = hitToolbar(p.x, p.y);
    if (bar && bar.tool) { world.state.tool = bar.tool; return; }
    if (bar && bar.action) {
      if (bar.action === 'cart') world.releaseCart();
      else if (bar.action === 'fire') world.fireDemoBall();
      else if (bar.action === 'pause') actions |= ACTION_PAUSE;
      else if (bar.action === 'clear') world.clearParts();
      return;
    }
    if (bar) return;
    if (p.y > 640) return;
    const tool = world.state.tool;
    if (tool === TOOL_GRAB) {
      grabbed = world.nearestParticle(p.x, p.y, 60);
      if (grabbed) grabbed.pinned = true;
    } else if (tool === TOOL_ERASE) {
      world.eraseAt(p.x, p.y);
    } else if (tool === TOOL_BLAST) {
      world.explodeAt(p.x, p.y);
    } else if (beamTool()) {
      dragStart = { x: Math.round(p.x), y: Math.round(p.y) };
      dragNow = dragStart;
    } else {
      world.placeAt(tool, p.x, p.y);
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const p = toField(event);
    pointer = p;
    if (dragStart) dragNow = p;
    if (grabbed) {
      grabbed.x = p.x;
      grabbed.y = p.y;
      grabbed.ox = p.x;
      grabbed.oy = p.y;
    }
  });

  function endPointer() {
    down = false;
    if (grabbed) {
      grabbed.pinned = false;
      grabbed = null;
    }
    if (dragStart && dragNow) {
      const dx = dragNow.x - dragStart.x;
      const dy = dragNow.y - dragStart.y;
      const len = Math.hypot(dx, dy);
      if (len >= 40) {
        const tool = world.state.tool;
        if (tool === TOOL_ROPE) {
          if (world.state.scrap >= COST[TOOL_ROPE]) {
            const part = world.parts.rope(dragStart.x, dragStart.y, dragNow.x, dragNow.y);
            world.state.parts.push(part);
            world.state.scrap -= COST[TOOL_ROPE];
            world.state.built += 1;
          }
        } else {
          world.placeBeam(dragStart.x, dragStart.y, dragNow.x, dragNow.y, tool);
        }
      }
    }
    dragStart = null;
    dragNow = null;
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  window.addEventListener('blur', () => {
    if (grabbed) { grabbed.pinned = false; grabbed = null; }
    dragStart = null;
    dragNow = null;
  });

  return {
    pointer() { return pointer; },
    isDown() { return down; },
    drag() { return { start: dragStart, now: dragNow }; },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
