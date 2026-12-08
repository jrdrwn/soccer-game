// Pocket Pitch — input: keyboard, mouse and on-screen touch buttons.
// One Input object owns every control; the game reads it once per frame and
// Input.endFrame() clears the edge-triggered "just pressed" set.

export class Input {
  constructor() {
    this.keys = new Set(); // codes currently held down
    this.justPressed = new Set(); // codes pressed since the last frame
    this.mouse = { x: 0, y: 0, clicked: false, down: false };
    // On-screen buttons (shown on touch devices): pass / shoot / sprint.
    this.touch = { pass: false, shoot: false, sprint: false };
    this.touchShootReleased = false; // edge: touch shoot button released
    this._shootHeld = false;
  }

  attach(canvas) {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        this.keys.add(e.code);
        this.justPressed.add(e.code);
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') this._spaceReleased = true;
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * 960;
      this.mouse.y = ((e.clientY - rect.top) / rect.height) * 600;
    });
    canvas.addEventListener('mousedown', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * 960;
      this.mouse.y = ((e.clientY - rect.top) / rect.height) * 600;
      this.mouse.down = true;
      this.mouse.clicked = true;
    });
    window.addEventListener('mouseup', () => {
      this.mouse.down = false;
    });
  }

  // Wire a DOM button (by id) to a touch control name.
  bindTouch(id, name) {
    const el = document.getElementById(id);
    if (!el) return;
    const down = (e) => {
      e.preventDefault();
      this.touch[name] = true;
      if (name === 'shoot') this._shootHeld = true;
    };
    const up = (e) => {
      e.preventDefault();
      this.touch[name] = false;
      if (name === 'shoot' && this._shootHeld) {
        this.touchShootReleased = true;
        this._shootHeld = false;
      }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('pointercancel', up);
  }

  down(code) {
    return this.keys.has(code);
  }

  pressed(code) {
    return this.justPressed.has(code);
  }

  // Movement vector from WASD or arrows, normalised.
  moveVector() {
    let x = 0;
    let y = 0;
    if (this.down('KeyA') || this.down('ArrowLeft')) x -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) x += 1;
    if (this.down('KeyW') || this.down('ArrowUp')) y -= 1;
    if (this.down('KeyS') || this.down('ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.hypot(x, y);
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  get sprinting() {
    return this.down('ShiftLeft') || this.down('ShiftRight') || this.touch.sprint;
  }

  get shootHeld() {
    return this.down('Space') || this.touch.shoot;
  }

  // True for one frame after the shoot button/key is released.
  get shootReleased() {
    return this._spaceReleased || this.touchShootReleased;
  }

  endFrame() {
    this.justPressed.clear();
    this.mouse.clicked = false;
    this.touchShootReleased = false;
    this._spaceReleased = false;
  }
}
