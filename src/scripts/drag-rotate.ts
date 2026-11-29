/**
 * Drag to turn a 3D model: horizontal drags turn it all the way round, vertical drags tilt it a
 * little; a flick keeps some momentum. When left alone it goes back to a slow turntable and an
 * upright tilt. On touch, vertical swipes still scroll the page (touch-action: pan-y). Links and
 * buttons on the stage stay clickable.
 *
 * Call `step(dt, now)` once per frame, then read `yaw` and `pitch`.
 */
export interface DragRotate {
  yaw: number;
  pitch: number;
  step(dt: number, now: number): void;
  dispose(): void;
}

export function dragRotate(
  stage: HTMLElement,
  {
    onDrag,
    spin = 0.25,
    idleAfter = 2500,
    maxPitch = 0.6,
  }: {
    /** called on every drag move: start the render loop, or draw one frame */
    onDrag?: () => void;
    /** turntable speed, radians per second */
    spin?: number;
    /** ms after a drag before the turntable resumes */
    idleAfter?: number;
    maxPitch?: number;
  } = {},
): DragRotate {
  const state = { down: false, vel: 0, last: -1e9 };
  let px = 0;
  let py = 0;
  let pt = 0;
  const prevTouch = stage.style.touchAction;
  const prevCursor = stage.style.cursor;
  stage.style.touchAction = 'pan-y';
  stage.style.cursor = 'grab';

  const api: DragRotate = {
    yaw: 0,
    pitch: 0,
    step(dt, now) {
      if (state.down) return;
      api.yaw += state.vel * dt;
      state.vel *= Math.pow(0.04, dt);
      if (now - state.last > idleAfter) {
        api.yaw += dt * spin;
        api.pitch += (0 - api.pitch) * Math.min(1, dt * 0.8);
      }
    },
    dispose() {
      stage.removeEventListener('pointerdown', onDown);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerup', onUp);
      stage.removeEventListener('pointercancel', onUp);
      stage.style.touchAction = prevTouch;
      stage.style.cursor = prevCursor;
    },
  };

  function onDown(ev: PointerEvent) {
    if ((ev.target as HTMLElement).closest('a, button')) return;
    state.down = true;
    state.vel = 0;
    px = ev.clientX;
    py = ev.clientY;
    pt = performance.now();
    stage.style.cursor = 'grabbing';
    stage.setPointerCapture(ev.pointerId);
    onDrag?.();
  }
  function onMove(ev: PointerEvent) {
    if (!state.down) return;
    const now = performance.now();
    const k = 6 / Math.max(400, stage.clientWidth);
    const dx = ev.clientX - px;
    const dy = ev.clientY - py;
    api.yaw += dx * k;
    api.pitch = Math.max(-maxPitch, Math.min(maxPitch, api.pitch + dy * k * 0.6));
    state.vel = (dx * k) / Math.max(0.008, (now - pt) / 1000);
    px = ev.clientX;
    py = ev.clientY;
    pt = now;
    state.last = now;
    onDrag?.();
  }
  function onUp(ev: PointerEvent) {
    if (!state.down) return;
    state.down = false;
    state.last = performance.now();
    if (performance.now() - pt > 80) state.vel = 0;
    stage.style.cursor = 'grab';
    if (stage.hasPointerCapture(ev.pointerId)) stage.releasePointerCapture(ev.pointerId);
  }
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  return api;
}
