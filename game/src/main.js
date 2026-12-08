// Pocket Pitch — bootstrap: canvas, game loop, and screenshot scenes.
// Opens the game full-screen in the page; ?shot=menu|play|goal|penalty
// renders one frozen scene (with &seed= for a deterministic crowd) for
// screenshots, exactly as the game itself draws it.

import { Game } from './game.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { draw } from './render.js';
import { PITCH_H, PITCH_W } from './config.js';

const canvas = document.getElementById('pitch');
const ctx = canvas.getContext('2d');
const sfx = new Sfx();
const game = new Game(sfx);
const input = new Input();
input.attach(canvas);
input.bindTouch('btn-pass', 'pass');
input.bindTouch('btn-shoot', 'shoot');
input.bindTouch('btn-sprint', 'sprint');

document.getElementById('btn-mute').addEventListener('click', () => {
  sfx.muted = !sfx.muted;
  document.getElementById('btn-mute').textContent = sfx.muted ? '🔇 Sound off' : '🔊 Sound on';
});

// A first gesture unlocks audio (browsers block sound before interaction).
window.addEventListener('pointerdown', () => sfx.ensure(), { once: true });
window.addEventListener('keydown', () => sfx.ensure(), { once: true });

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || '7');

if (shot) {
  // Frozen scene for a screenshot: build it, settle it, draw it once.
  game.setScene(shot, seed);
  draw(ctx, game);
  document.title = `Pocket Pitch — ${shot}`;
} else {
  // Live game: fixed-step updates, render every animation frame.
  let last = performance.now();
  let acc = 0;
  const STEP = 1 / 60;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= STEP) {
      game.update(STEP, input);
      input.endFrame();
      acc -= STEP;
    }
    draw(ctx, game);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
