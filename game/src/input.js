// Input: keyboard (arrows/WASD steer and throttle, Shift boost, C camera, P pause, R restart,
// 1/2/3 sortie select, Enter start) and mouse steering (offset from screen centre banks and
// pitches the plane, wheel trims throttle, click starts). Events are queued as actions for
// the main loop; held state is polled each fixed step.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.actions = [];
    this.mouse = { x: 0, y: 0, active: false, lastMove: -1e9 };
    this.wheel = 0;
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        if (e.code === 'Enter' || e.code === 'Space') this.actions.push('confirm');
        if (e.code === 'KeyC') this.actions.push('camera');
        if (e.code === 'KeyP' || e.code === 'Escape') this.actions.push('pause');
        if (e.code === 'KeyR') this.actions.push('restart');
        if (e.code === 'KeyM') this.actions.push('mute');
        if (e.code === 'Digit1') this.actions.push('mission0');
        if (e.code === 'Digit2') this.actions.push('mission1');
        if (e.code === 'Digit3') this.actions.push('mission2');
      }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      this.mouse.y = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
      this.mouse.active = true;
      this.mouse.lastMove = performance.now();
    });
    canvas.addEventListener('pointerdown', () => this.actions.push('confirm'));
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheel += e.deltaY < 0 ? 0.06 : -0.06;
    }, { passive: false });
  }

  /** Current flight controls for one simulation step. */
  controls() {
    const k = this.keys;
    let roll = 0, pitch = 0;
    if (k.has('ArrowLeft') || k.has('KeyA')) roll -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) roll += 1;
    if (k.has('ArrowUp')) pitch += 1;
    if (k.has('ArrowDown')) pitch -= 1;
    // Mouse steering takes over while the pointer has moved recently and no key is held.
    if (roll === 0 && pitch === 0 && this.mouse.active
      && performance.now() - this.mouse.lastMove < 4000) {
      roll = clamp(this.mouse.x * 1.5, -1, 1);
      pitch = clamp(-this.mouse.y * 1.35, -1, 1);
      if (Math.abs(roll) < 0.07) roll = 0;
      if (Math.abs(pitch) < 0.07) pitch = 0;
    }
    let throttleDelta = this.wheel;
    this.wheel = 0;
    if (k.has('KeyW')) throttleDelta += 0.55;
    if (k.has('KeyS')) throttleDelta -= 0.55;
    return {
      roll, pitch, throttleDelta,
      boost: k.has('ShiftLeft') || k.has('ShiftRight'),
    };
  }

  drain() { const a = this.actions; this.actions = []; return a; }
}
