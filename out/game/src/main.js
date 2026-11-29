// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens:
// title, play, paused and challenge complete. Sound is a few procedural
// WebAudio blips, off until the player first interacts.
//
// ?seed=N fixes the world's rolls. ?shot=start|build|play|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.

import { BEST_KEY, SOUND_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';
import { EVENT_BREAK, EVENT_EXPLODE, EVENT_HARD_HIT } from './physics.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

let audio = null;
let soundOn = true;
try {
  soundOn = window.localStorage.getItem(SOUND_KEY) !== 'off';
} catch {
  soundOn = true;
}

function blip(freq, dur, type, vol) {
  if (!soundOn) return;
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol || 0.08, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + dur);
  } catch {
    // No audio device: the game plays silent.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  const ui = { dragStart: null, dragNow: null, hover: null, ...(scene.ui || {}) };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, ui, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;
  const input = createInput(canvas, world, () => screen);
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  world.attract();

  function announce(message) {
    status.textContent = message;
  }

  function totalStars() {
    return world.state.stars.bridge + world.state.stars.tower + world.state.stars.demo;
  }

  function startGame() {
    world.setMode(world.state.mode);
    screen = SCREEN_PLAY;
    announce('Playing. Build with the mouse, keys 1 to 0 pick tools.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (totalStars() > best) {
      best = totalStars();
      saveBest(best);
    }
    announce(`Challenge complete. ${totalStars()} stars of 9.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    const flags = world.step();
    if (flags & EVENT_BREAK) blip(140, 0.12, 'triangle', 0.06);
    if (flags & EVENT_EXPLODE) blip(60, 0.5, 'sawtooth', 0.12);
    else if (flags & EVENT_HARD_HIT) blip(220, 0.06, 'square', 0.03);
    if (screen === SCREEN_TITLE) return;
    if (world.state.challengeDone && screen === SCREEN_PLAY) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const drag = input.drag();
    const ui = { dragStart: drag.start, dragNow: drag.now, hover: null };
    renderer.draw(world.state, screen, ui, best);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('GRAVITYWORKS. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

// A handle for automated checks (and the curious): the live world.
window.__gravityworks = { world, version: 1 };
