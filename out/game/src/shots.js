// The screenshot scenes behind ?shot=start|build|play|end. Each one plays
// the real rules forward from a fresh world for a fixed number of steps, so
// the frame is what a short game really looks like and the same seed always
// gives the same frame. No scene is drawn by hand: beams are placed, balls
// are fired, a barrel is detonated, and the engine decides what breaks.

import { STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { MODE_BRIDGE, MODE_DEMO, TOOL_BALL, TOOL_STEEL, TOOL_STONE, TOOL_TNT, TOOL_WOOD } from './world.js';
import { MAT_STEEL, MAT_WOOD } from './parts.js';

function run(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) world.step();
}

function bridgeDeck(world, mat) {
  // Three beams end to end, each end resting on a solid lip: the deck is
  // one welded span. No strut touches the ground — a strut whose foot
  // rests on the lip closes a triangle with the deck and the ground, and
  // the ground push fights the solver until the truss launches itself.
  // The first beam starts at 594, not 600: its end particle would
  // otherwise start inside the ground and kick the deck on step one.
  world.freeBeam(440, 594, 590, 566, mat);
  world.freeBeam(590, 566, 700, 566, mat);
  world.freeBeam(700, 566, 810, 588, mat);
}

/**
 * Set `world` to the named scene and return the screen to draw over it, the
 * best stars to show, and any drag preview the toolbar scene needs.
 */
export function stageShot(name, world) {
  if (name === 'build') {
    world.setMode(MODE_BRIDGE);
    world.state.tool = TOOL_WOOD;
    // One beam resting on the land, its far tip at the lip: most of its
    // length is ashore, so it cannot tip into the gap on its own. (A
    // second beam welded past the lip was tried: the pair seesaws off
    // the lip within a second, so the drag preview carries the intent
    // instead of a second plank.)
    world.freeBeam(380, 590, 500, 566, MAT_WOOD);
    world.freePlace(TOOL_BALL, 250, 584);
    world.freePlace(TOOL_BALL, 300, 584);
    world.freePlace(TOOL_TNT, 180, 581);
    run(world, 1.2);
    return {
      screen: SCREEN_PLAY, best: 3,
      ui: { dragStart: { x: 500, y: 566 }, dragNow: { x: 620, y: 566 } },
    };
  }

  if (name === 'play') {
    world.setMode(MODE_DEMO);
    world.freePlace(TOOL_TNT, 880, 560);
    world.fireDemoBall();
    run(world, 1.5);
    // A barrel at the tower's foot goes off as the wrecking ball lands.
    world.explodeAt(880, 560);
    run(world, 0.55);
    return { screen: SCREEN_PLAY, best: 3, ui: {} };
  }

  if (name === 'end') {
    world.setMode(MODE_BRIDGE);
    bridgeDeck(world, MAT_STEEL);
    world.releaseCart();
    for (let i = 0; i < 60 / STEP; i += 1) {
      world.step();
      if (world.state.challengeDone) break;
    }
    // The frame is the play screen the moment the cart arrives, not the
    // complete panel: the panel used to hide the bridge and the cart
    // behind its own overlay, so the result it announced was invisible.
    // The award float is still fresh, so "BRIDGE HELD! ★" reads over
    // the cart at the goal.
    return { screen: SCREEN_PLAY, best: 3, ui: {} };
  }

  // start (and any other name): the title over a settled, lived-in yard.
  world.attract();
  run(world, 5);
  return { screen: SCREEN_TITLE, best: 3, ui: {} };
}
